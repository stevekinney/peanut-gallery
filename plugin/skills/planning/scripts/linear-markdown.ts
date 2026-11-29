/**
 * Linear rewrites Markdown when it stores an issue or project body, so a read-back is never
 * byte-identical to the drafted text. This reduces both sides to a comparable form.
 *
 * Observed in real read-backs on 2026-11-29:
 * - `-` bullets become `*` bullets;
 * - blank lines appear after headings and around lists;
 * - a bare domain becomes `[domain](<http://domain>)`;
 * - a link target is wrapped in angle brackets, `[text](<https://...>)`.
 *
 * Also tolerated, as forms Linear may produce but that were not observed in that run: `+`
 * bullets, `mailto:` and `https:` auto-links, and backslash-escaped ASCII punctuation.
 *
 * Fenced blocks and inline code spans are compared exactly, because Linear leaves them alone.
 * Substantive text differences still compare unequal.
 */
// A fence may open after indentation or list-item markers, such as "- ```sh" or "1. ~~~".
const fenceOpen = /^(\s*(?:(?:[*+-]|\d+[.)])\s+)*)(`{3,}|~{3,})/u;
const autoLink = /\[([^\]\n]+)\]\(<?([^()<>\s]+)>?\)/gu;
const angleLink = /<((?:https?|mailto):[^<>\s]+)>/gu;
// Linear wraps any link destination in angle brackets, whatever its scheme.
const bracketedTarget = /\]\(<([^<>\n]*)>\)/gu;
const escaped = /\\([!-/:-@[-`{-~])/gu;
const bulletMarker = /^(\s*)[*+-] /u;
// Code spans are swapped for these placeholders while prose rules run, then restored.
const placeholder = /\u0000(\d+)\u0000/gu;

function prose(segment: string): string {
  return segment
    .replace(bracketedTarget, ']($1)')
    .replace(autoLink, (link, text: string, target: string) => {
      const plain = text.replace(escaped, '$1');
      return [plain, `http://${plain}`, `https://${plain}`, `mailto:${plain}`].includes(target) ? plain : link;
    })
    .replace(angleLink, '$1')
    .replace(escaped, '$1');
}

/** Length of the backtick run starting at `index`. */
function run(text: string, index: number): number {
  let end = index;
  while (text[end] === '`') end++;
  return end - index;
}

/**
 * Normalize one paragraph, a run of non-blank lines outside fences. A code span opens on a
 * backtick run and closes on the next run of exactly the same length in the same paragraph, so
 * a shorter run inside it, or a line break, stays code. An unmatched run is literal text, and a
 * backslash-escaped backtick opens nothing.
 */
function paragraph(text: string): string {
  const spans: string[] = [];
  let masked = '';
  let proseStart = 0;
  let index = 0;
  while (index < text.length) {
    if (text[index] === '\\') { index += 2; continue; }
    if (text[index] !== '`') { index++; continue; }
    const length = run(text, index);
    let close = index + length;
    while (close < text.length && (text[close] !== '`' || run(text, close) !== length)) close += text[close] === '`' ? run(text, close) : 1;
    if (close >= text.length) { index += length; continue; }
    masked += text.slice(proseStart, index) + `\u0000${spans.push(text.slice(index, close + length)) - 1}\u0000`;
    index = proseStart = close + length;
  }
  masked += text.slice(proseStart);
  return masked
    .split('\n')
    .map(line => prose(line.trimEnd().replace(bulletMarker, '$1- ')))
    .join('\n')
    .replace(placeholder, (match, n: string) => spans[Number(n)] ?? match);
}

const indentedCode = /^( {4,}|\t)/u;
const listItem = /^\s*(?:[*+-]|\d+[.)])\s/u;

export function normalizeLinearMarkdown(text: string): string {
  const source = text.replace(/\r\n?/gu, '\n').split('\n');
  const blocks: string[] = [];
  let lines: string[] = [];
  // Whether the previous line can be followed by an indented code block: the start, a blank
  // line, a heading, or the end of a fence. A paragraph line cannot be interrupted by one.
  let blockBoundary = true;
  // Whether recent prose belongs to a list, whose indented lines are list content, not code.
  let inList = false;
  const flush = () => { if (lines.length) blocks.push(paragraph(lines.join('\n'))); lines = []; };
  for (let index = 0; index < source.length; index++) {
    const raw = source[index]!;
    const found = fenceOpen.exec(raw);
    // A backtick fence's info string cannot contain backticks; such a line holds a code span.
    const open = found && !(found[2]![0] === '`' && raw.slice(found[0].length).includes('`')) ? found : null;
    if (open) {
      flush();
      const marker = open[2]!;
      const closing = new RegExp(`^\\s*${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`, 'u');
      blocks.push(open[1]!.replace(/[*+-](?=\s)/gu, '-') + raw.slice(open[1]!.length).trimEnd());
      // A fence closes only on the same marker character, at least as long, with nothing after it.
      while (++index < source.length && !closing.test(source[index]!)) blocks.push(source[index]!);
      if (index < source.length) blocks.push(source[index]!.trimEnd());
      blockBoundary = true; inList = false;
    } else if (!raw.trim()) {
      flush();
      blockBoundary = true;
    } else if (blockBoundary && !inList && indentedCode.test(raw)) {
      // An indented code block runs through indented and blank lines; it is compared exactly.
      flush();
      let end = index;
      for (let next = index; next < source.length && (indentedCode.test(source[next]!) || !source[next]!.trim()); next++)
        if (source[next]!.trim()) end = next;
      blocks.push(...source.slice(index, end + 1));
      index = end;
      blockBoundary = false;
    } else {
      const heading = /^ {0,3}#{1,6}(\s|$)/u.test(raw);
      if (listItem.test(raw)) inList = true;
      else if (!/^\s/u.test(raw)) inList = false;
      lines.push(raw);
      if (heading) flush();
      blockBoundary = heading;
    }
  }
  flush();
  return blocks.join('\n').trim();
}
