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
const escaped = /\\([!-/:-@[-`{-~])/gu;
const bulletMarker = /^(\s*)[*+-] /u;
// Code spans are swapped for these placeholders while prose rules run, then restored.
const placeholder = /\u0000(\d+)\u0000/gu;

function prose(segment: string): string {
  return segment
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

export function normalizeLinearMarkdown(text: string): string {
  const blocks: string[] = [];
  let lines: string[] = [];
  const flush = () => { if (lines.length) blocks.push(paragraph(lines.join('\n'))); lines = []; };
  // A fence closes only on the same marker character, at least as long, with nothing after it.
  let closing: RegExp | undefined;
  for (const raw of text.replace(/\r\n?/gu, '\n').split('\n')) {
    if (closing) {
      blocks.push(closing.test(raw) ? raw.trimEnd() : raw);
      if (closing.test(raw)) closing = undefined;
      continue;
    }
    const open = fenceOpen.exec(raw);
    if (open) {
      flush();
      const marker = open[2]!;
      closing = new RegExp(`^\\s*${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`, 'u');
      blocks.push(open[1]!.replace(/[*+-](?=\s)/gu, '-') + raw.slice(open[1]!.length).trimEnd());
    } else if (raw.trim()) lines.push(raw);
    else flush();
  }
  flush();
  return blocks.join('\n').trim();
}
