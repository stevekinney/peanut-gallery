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
const fence = /^\s*(```|~~~)/u;
const codeSpan = /(`+)[^`]*?\1/gu;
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

function line(text: string): string {
  const bullet = text.replace(/^(\s*)[*+-] /u, '$1- ');
  let result = '';
  let last = 0;
  for (const match of bullet.matchAll(codeSpan)) {
    result += prose(bullet.slice(last, match.index)) + match[0];
    last = match.index + match[0].length;
  }
  return result + prose(bullet.slice(last));
}

export function normalizeLinearMarkdown(text: string): string {
  const lines: string[] = [];
  let fenced = false;
  for (const raw of text.replace(/\r\n?/gu, '\n').split('\n')) {
    if (fence.test(raw)) {
      fenced = !fenced;
      lines.push(raw.trimEnd());
    } else if (fenced) lines.push(raw);
    else if (raw.trim()) lines.push(line(raw.trimEnd()));
  }
  return lines.join('\n').trim();
}
