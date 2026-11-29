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
const fenceOpen = /^ {0,3}(`{3,}|~{3,})/u;
const autoLink = /\[([^\]\n]+)\]\(<?([^()<>\s]+)>?\)/gu;
const angleLink = /<((?:https?|mailto):[^<>\s]+)>/gu;
const escaped = /\\([!-/:-@[-`{-~])/gu;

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
 * Split a line into prose and code spans. A span opens on a backtick run and closes on the next
 * run of exactly the same length, so a shorter run inside it stays code. An unmatched run is
 * literal text, and a backslash-escaped backtick opens nothing.
 */
function line(text: string): string {
  const bullet = text.replace(/^(\s*)[*+-] /u, '$1- ');
  let result = '';
  let proseStart = 0;
  let index = 0;
  while (index < bullet.length) {
    if (bullet[index] === '\\') { index += 2; continue; }
    if (bullet[index] !== '`') { index++; continue; }
    const length = run(bullet, index);
    let close = index + length;
    while (close < bullet.length && (bullet[close] !== '`' || run(bullet, close) !== length)) close += bullet[close] === '`' ? run(bullet, close) : 1;
    if (close >= bullet.length) { index += length; continue; }
    result += prose(bullet.slice(proseStart, index)) + bullet.slice(index, close + length);
    index = proseStart = close + length;
  }
  return result + prose(bullet.slice(proseStart));
}

export function normalizeLinearMarkdown(text: string): string {
  const lines: string[] = [];
  // A fence closes only on the same marker character, at least as long, with nothing after it.
  let fence: string | undefined;
  for (const raw of text.replace(/\r\n?/gu, '\n').split('\n')) {
    if (fence) {
      const closing = new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`, 'u');
      if (closing.test(raw)) { fence = undefined; lines.push(raw.trimEnd()); }
      else lines.push(raw);
      continue;
    }
    const opening = fenceOpen.exec(raw)?.[1];
    if (opening) { fence = opening; lines.push(raw.trimEnd()); }
    else if (raw.trim()) lines.push(line(raw.trimEnd()));
  }
  return lines.join('\n').trim();
}
