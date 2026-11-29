/**
 * Linear rewrites Markdown when it stores an issue description or project content, so a
 * read-back is never byte-identical to the drafted text. `linearMarkdownMatches` decides whether
 * a stored body is the drafted body plus only the rewrites Linear makes.
 *
 * Observed in real read-backs on 2026-11-29:
 * - `-` bullets become `*` bullets;
 * - blank lines appear after headings and around lists;
 * - a bare domain becomes `[domain](<http://domain>)`;
 * - a link target is wrapped in angle brackets, `[text](<https://...>)`.
 * Also tolerated, though not observed in that run: `+` bullets stored as `*`, `https:` and
 * `mailto:` auto-links, and backslash-escaped ASCII punctuation.
 *
 * Code is compared exactly. Fenced blocks, indented code blocks and inline code spans are held
 * aside, and both bodies must hold the same code in the same order. The rest is prose.
 *
 * Prose is compared in two ways. Blank lines, trailing whitespace, line endings, auto-links and
 * angle brackets around link targets are ignored on both sides. The two rewrites that erase a
 * distinction are allowed in one direction only: the stored body may add a backslash before
 * ASCII punctuation, and may show a `*` bullet where the draft has `-` or `+`. A stored body that
 * drops a drafted backslash, or turns a drafted `*` bullet into `-`, does not match. So text the
 * detection misses as code can only pass with a change identical to one Linear itself makes.
 */
// A fence may open after indentation or list-item markers, such as "- ```sh" or "1. ~~~".
const fenceOpen = /^(\s*(?:(?:[*+-]|\d+[.)])\s+)*)(`{3,}|~{3,})/u;
const indentedCode = /^( {4,}|\t)/u;
const listItem = /^\s*(?:[*+-]|\d+[.)])\s/u;
const autoLink = /\[([^\]\n]+)\]\(<?([^()<>\s]+)>?\)/gu;
const angleLink = /<((?:https?|mailto):[^<>\s]+)>/gu;
// Linear wraps any link destination in angle brackets, whatever its scheme.
const bracketedTarget = /\]\(<([^<>\n]*)>\)/gu;
const escaped = /\\([!-/:-@[-`{-~])/gu;
const punctuation = /^[!-/:-@[-`{-~]$/u;
const storedBullet = /^(\s*)\* /u;
const draftedBullet = /^(\s*)[*+-] /u;

/** A body split into prose lines, with each code region replaced by a numbered placeholder. */
type Masked = { prose: string[]; code: string[] };

const hold = (code: string[], text: string) => `\u0000${code.push(text) - 1}\u0000`;

/** Symmetric prose rewrites: link forms Linear produces, compared as their plain form. */
function links(line: string): string {
  return line
    .replace(bracketedTarget, ']($1)')
    .replace(autoLink, (link, text: string, target: string) => {
      const plain = text.replace(escaped, '$1');
      return [plain, `http://${plain}`, `https://${plain}`, `mailto:${plain}`].includes(target) ? plain : link;
    })
    .replace(angleLink, '$1');
}

/** Length of the backtick run starting at `index`. */
function run(text: string, index: number): number {
  let end = index;
  while (text[end] === '`') end++;
  return end - index;
}

/**
 * Mask the code spans of one paragraph, a run of non-blank lines outside fences. A span opens on
 * a backtick run and closes on the next run of exactly the same length in the same paragraph,
 * so a shorter run inside it, or a line break, stays code. An unmatched run is literal text, and
 * a backslash-escaped backtick opens nothing.
 */
function paragraph(text: string, code: string[]): string[] {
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
    masked += text.slice(proseStart, index) + hold(code, text.slice(index, close + length));
    index = proseStart = close + length;
  }
  masked += text.slice(proseStart);
  return masked.split('\n').map(line => links(line.trimEnd()));
}

function mask(text: string): Masked {
  const source = text.replace(/\r\n?/gu, '\n').split('\n');
  const prose: string[] = [];
  const code: string[] = [];
  let lines: string[] = [];
  // Whether the previous line can be followed by an indented code block: the start, a blank
  // line, a heading, or the end of a fence. A paragraph line cannot be interrupted by one.
  let blockBoundary = true;
  // Whether recent prose belongs to a list, whose indented lines are list content, not code.
  let inList = false;
  const flush = () => { if (lines.length) prose.push(...paragraph(lines.join('\n'), code)); lines = []; };
  for (let index = 0; index < source.length; index++) {
    const raw = source[index]!;
    const found = fenceOpen.exec(raw);
    // A backtick fence's info string cannot contain backticks; such a line holds a code span.
    const open = found && !(found[2]![0] === '`' && raw.slice(found[0].length).includes('`')) ? found : null;
    if (open) {
      flush();
      const marker = open[2]!;
      const closing = new RegExp(`^\\s*${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`, 'u');
      const block = [raw.slice(open[1]!.length).trimEnd()];
      // A fence closes only on the same marker character, at least as long, with nothing after it.
      while (++index < source.length && !closing.test(source[index]!)) block.push(source[index]!);
      if (index < source.length) block.push(source[index]!.trimEnd());
      // The list markers before the fence are prose; the fence itself is code.
      prose.push(open[1]!.trimEnd() ? `${open[1]!}${hold(code, block.join('\n'))}` : hold(code, block.join('\n')));
      blockBoundary = true; inList = false;
    } else if (!raw.trim()) {
      flush();
      blockBoundary = true;
    } else if (blockBoundary && !inList && indentedCode.test(raw)) {
      // An indented code block runs through indented and blank lines.
      flush();
      let end = index;
      for (let next = index; next < source.length && (indentedCode.test(source[next]!) || !source[next]!.trim()); next++)
        if (source[next]!.trim()) end = next;
      prose.push(hold(code, source.slice(index, end + 1).join('\n')));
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
  return { prose: prose.filter(line => line.trim()), code };
}

/**
 * Whether `stored` is `drafted` with backslashes added before ASCII punctuation. Every step
 * consumes one drafted character: either the same character, or a stored backslash followed by
 * that punctuation character. Tracking every reachable stored position keeps it exact.
 */
function escapedFrom(stored: string, drafted: string): boolean {
  let positions = new Set([0]);
  // Walk by UTF-16 code unit, as indexing does; escapes only ever precede ASCII punctuation.
  for (let index = 0; index < drafted.length; index++) {
    const character = drafted[index]!;
    const next = new Set<number>();
    for (const at of positions) {
      if (stored[at] === character) next.add(at + 1);
      if (stored[at] === '\\' && stored[at + 1] === character && punctuation.test(character)) next.add(at + 2);
    }
    if (!next.size) return false;
    positions = next;
  }
  return positions.has(stored.length);
}

function lineMatches(stored: string, drafted: string): boolean {
  const bullet = storedBullet.exec(stored);
  const draft = draftedBullet.exec(drafted);
  if (bullet && draft && bullet[1] === draft[1])
    return escapedFrom(stored.slice(bullet[0].length), drafted.slice(draft[0].length));
  return escapedFrom(stored, drafted);
}

/** Whether a stored Linear body is the drafted body with only Linear's own rewrites. */
export function linearMarkdownMatches(stored: string, drafted: string): boolean {
  const a = mask(stored);
  const b = mask(drafted);
  return a.code.length === b.code.length && a.code.every((code, index) => code === b.code[index]) &&
    a.prose.length === b.prose.length && a.prose.every((line, index) => lineMatches(line, b.prose[index]!));
}
