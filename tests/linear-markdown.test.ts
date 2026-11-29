import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linearMarkdownMatches } from '../plugin/skills/planning/scripts/linear-markdown.ts';

/** Asserts how a stored Linear body compares with the body that was drafted. */
const accepts = (stored: string, drafted: string) => assert.equal(linearMarkdownMatches(stored, drafted), true, `stored ${JSON.stringify(stored)} should match drafted ${JSON.stringify(drafted)}`);
const rejects = (stored: string, drafted: string) => assert.equal(linearMarkdownMatches(stored, drafted), false, `stored ${JSON.stringify(stored)} should not match drafted ${JSON.stringify(drafted)}`);

// Observed in real Linear read-backs on 2026-11-29: `*` bullets, blank lines after headings and
// around lists, `[domain](<http://domain>)` auto-links, and angle-bracketed link targets. The
// mailto link and the escapes are tolerated forms, not observed rewrites.
const drafted = [
  '## Brief',
  'Launch example.com with the `example.com` sending domain.',
  '',
  '## Current behavior',
  'Anchor: abc1234',
  '- See [the contract](https://github.com/owner/repository) and `REQUIREMENTS.md` names the launch domain (verified).',
  '- Contact: owner@example.com',
  '',
  '## Acceptance criteria',
  '- AC-1: Public DNS returns Cloudflare nameservers for example.com.',
  '  - Nested detail_with_underscores',
  "- Command: `grep -cE '^(Limit) \\((Provider)\\):' docs/notes.md` (expect 2)",
].join('\n');

const linear = [
  '## Brief',
  '',
  'Launch [example.com](<http://example.com>) with the `example.com` sending domain.',
  '',
  '## Current behavior',
  '',
  'Anchor: abc1234',
  '',
  '* See [the contract](<https://github.com/owner/repository>) and `REQUIREMENTS.md` names the launch domain (verified).',
  '* Contact: [owner@example.com](<mailto:owner@example.com>)',
  '',
  '## Acceptance criteria',
  '',
  '* AC-1: Public DNS returns Cloudflare nameservers for [example.com](<http://example.com>)\\.',
  '  * Nested detail\\_with\\_underscores',
  "* Command: `grep -cE '^(Limit) \\((Provider)\\):' docs/notes.md` (expect 2)",
  '',
].join('\n');

test('a Linear read-back matches its draft, and only in that direction', () => {
  assert.notEqual(linear, drafted);
  accepts(linear, drafted);
  // Linear adds `*` bullets and escapes; a stored body without them is not Linear's rewrite of one with them.
  rejects(drafted, linear);
});

test('real differences are rejected', () => {
  rejects(linear.replace('AC-1', 'AC-2'), drafted);
  rejects(linear.replace('nameservers', 'records'), drafted);
  // A link to a different target is a real change, not an auto-link.
  rejects('[example.com](<https://other.example>)', 'example.com');
  rejects('[contract](<https://other.example>)', '[contract](https://example.com)');
});

test('the stored body may add escapes and `*` bullets but not remove them', () => {
  accepts('Use \\*this\\* literally.', 'Use *this* literally.');
  rejects('Use *this* literally.', 'Use \\*this\\* literally.');
  accepts('Use \\*this\\* literally.', 'Use \\*this\\* literally.');
  // An escaped backslash before an escaped asterisk still resolves to the drafted `\*`.
  accepts('a \\\\\\* b', 'a \\* b');
  accepts('* item', '- item');
  accepts('* item', '+ item');
  rejects('- item', '* item');
  rejects('  * item', '- item');
});

test('code spans and fenced blocks are compared exactly', () => {
  rejects('`a\\_b`', '`a_b`');
  rejects('`a_b`', '`a\\_b`');
  const fence = ['```sh', '* not a bullet', '', 'echo \\$HOME', '```'].join('\n');
  accepts(fence, fence);
  rejects(fence, fence.replace('* not', '- not'));
  rejects(fence.replace('* not', '- not'), fence);
});

test('line endings and trailing whitespace do not count', () => {
  accepts('## Brief\r\n\r\n- one  \r\n- two\r\n', '## Brief\n- one\n- two');
});

test('a fence closes only on a matching marker at least as long as the opening one', () => {
  const four = (bullet: string) => ['````md', '```', `${bullet} literal`, '```', '````'].join('\n');
  rejects(four('*'), four('-'));
  rejects(four('-'), four('*'));
  const tilde = (bullet: string) => ['~~~', '```', `${bullet} literal`, '~~~'].join('\n');
  rejects(tilde('*'), tilde('-'));
  // Prose after a properly closed fence still takes Linear's bullet rewrite.
  accepts(['````', '```', '````', '* after'].join('\n'), ['````', '```', '````', '- after'].join('\n'));
});

test('a code span closes only on a backtick run of the same length', () => {
  rejects('``a\\_b ` c``', '``a_b ` c``');
  rejects('``a_b ` c``', '``a\\_b ` c``');
  // An unmatched run is literal, and the prose around it still takes escapes.
  accepts('one `` two\\_three', 'one `` two_three');
  accepts('`a` then \\_ then ``b ` c``', '`a` then _ then ``b ` c``');
});

test('a code span that continues onto the next line stays exact', () => {
  rejects('Run `a\\_b\nc` now.', 'Run `a_b\nc` now.');
  rejects('Run `a_b\nc` now.', 'Run `a\\_b\nc` now.');
  accepts('Run `a\\_b\nc` now \\_ here.', 'Run `a\\_b\nc` now _ here.');
  // A blank line ends the paragraph, so a backtick before it cannot pair with one after it.
  accepts('one ` two\\_a\n\nthree\\_b ` four', 'one ` two_a\n\nthree_b ` four');
});

test('a fence opened on a list-item line is tracked and its marker takes the bullet rewrite', () => {
  const body = (bullet: string) => [`${bullet} \`\`\`sh`, '  * literal', '  ```', `${bullet} after`].join('\n');
  accepts(body('*'), body('-'));
  rejects(body('*').replace('  * literal', '  - literal'), body('*'));
  rejects(body('*'), body('*').replace('  * literal', '  - literal'));
  accepts(['1. ```', '* literal', '   ```', '* after'].join('\n'), ['1. ```', '* literal', '   ```', '- after'].join('\n'));
});

test('an indented code block stays exact, but list and paragraph continuations do not', () => {
  const code = (command: string) => `Run this:\n\n    echo ${command}\n\n    echo done\n\n* after`;
  rejects(code('*'), code('\\*'));
  rejects(code('\\*'), code('*'));
  rejects('## Heading\n    a\\_b', '## Heading\n    a_b');
  // Without a blank line, an indented line continues the paragraph and is prose.
  accepts('Text\n    a\\_b', 'Text\n    a_b');
  accepts('* item\n\n    * nested\\_one', '- item\n    - nested_one');
});

test('angle brackets around any link target are dropped', () => {
  accepts('See [contract](<docs/contract.md>).', 'See [contract](docs/contract.md).');
  accepts('See [below](<#acceptance-criteria>).', 'See [below](#acceptance-criteria).');
  rejects('See [contract](<docs/other.md>).', 'See [contract](docs/contract.md).');
});

test('a backtick run with backticks later on the line is a code span, not a fence', () => {
  const body = (bullet: string) => ['```echo```', '', `${bullet} after`].join('\n');
  accepts(body('*'), body('-'));
  // A tilde fence may carry backticks in its info string.
  rejects(['~~~ `sh`', '- literal', '~~~'].join('\n'), ['~~~ `sh`', '* literal', '~~~'].join('\n'));
});

test('code the detection misses can lose nothing, only gain what Linear adds', () => {
  // Indented code inside a list item, and a fence inside a blockquote, read as prose. A stored
  // body that drops a drafted escape is still rejected.
  rejects('- Run this:\n\n      echo *\n      echo done', '- Run this:\n\n      echo \\*\n      echo done');
  rejects('> ~~~sh\n> echo *\n> ~~~', '> ~~~sh\n> echo \\*\n> ~~~');
  // The reverse is accepted: an added escape there is indistinguishable from Linear's own escaping.
  accepts('- Run this:\n\n      echo \\*\n      echo done', '- Run this:\n\n      echo *\n      echo done');
});

test('characters outside the Basic Multilingual Plane compare like any other', () => {
  accepts('* 🚀 Launch', '- 🚀 Launch');
  accepts('🚀 \\* 🎉', '🚀 * 🎉');
  rejects('* 🚀 Launch', '- 🎉 Launch');
});
