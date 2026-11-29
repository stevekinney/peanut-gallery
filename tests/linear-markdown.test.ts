import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeLinearMarkdown as normalize } from '../plugin/skills/planning/scripts/linear-markdown.ts';

// Observed in real Linear read-backs on 2026-11-29: `*` bullets, blank lines after headings and around
// lists, `[domain](<http://domain>)` auto-links, and angle-bracketed link targets. The mailto link and
// the escapes are accepted forms the comparison also tolerates, not observed rewrites.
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

test('a drafted body and its Linear read-back normalize to the same text', () => {
  assert.notEqual(linear, drafted);
  assert.equal(normalize(linear), normalize(drafted));
});

test('normalization keeps real differences visible', () => {
  assert.notEqual(normalize(linear.replace('AC-1', 'AC-2')), normalize(drafted));
  assert.notEqual(normalize(linear.replace('nameservers', 'records')), normalize(drafted));
  // A link to a different target is a real change, not an auto-link.
  assert.notEqual(normalize('[example.com](<https://other.example>)'), normalize('example.com'));
  assert.notEqual(normalize('[contract](<https://other.example>)'), normalize('[contract](https://example.com)'));
});

test('code spans and fenced blocks are compared exactly', () => {
  assert.notEqual(normalize('`a\\_b`'), normalize('`a_b`'));
  const fence = ['```sh', '* not a bullet', '', 'echo \\$HOME', '```'].join('\n');
  assert.equal(normalize(fence), fence);
  assert.notEqual(normalize(fence), normalize(fence.replace('* not', '- not')));
});

test('line endings and trailing whitespace do not count', () => {
  assert.equal(normalize('## Brief\r\n\r\n- one  \r\n- two\r\n'), normalize('## Brief\n- one\n- two'));
});

test('a fence closes only on a matching marker at least as long as the opening one', () => {
  const four = (bullet: string) => ['````md', '```', `${bullet} literal`, '```', '````'].join('\n');
  assert.notEqual(normalize(four('*')), normalize(four('-')));
  const tilde = (bullet: string) => ['~~~', '```', `${bullet} literal`, '~~~'].join('\n');
  assert.notEqual(normalize(tilde('*')), normalize(tilde('-')));
  assert.equal(normalize(four('*')), four('*'));
  // Prose after a properly closed fence is still normalized.
  assert.equal(normalize(['````', '```', '````', '* after'].join('\n')), ['````', '```', '````', '- after'].join('\n'));
});

test('a code span closes only on a backtick run of the same length', () => {
  assert.notEqual(normalize('``a\\_b ` c``'), normalize('``a_b ` c``'));
  assert.equal(normalize('``a\\_b ` c``'), '``a\\_b ` c``');
  // An unmatched run is literal, and the prose around it is still normalized.
  assert.equal(normalize('one `` two\\_three'), 'one `` two_three');
  assert.equal(normalize('`a` then \\_ then ``b ` c``'), '`a` then _ then ``b ` c``');
});

test('a code span that continues onto the next line stays exact', () => {
  assert.notEqual(normalize('Run `a\\_b\nc` now.'), normalize('Run `a_b\nc` now.'));
  assert.equal(normalize('Run `a\\_b\nc` now \\_ here.'), 'Run `a\\_b\nc` now _ here.');
  // A blank line ends the paragraph, so a backtick before it cannot pair with one after it.
  assert.equal(normalize('one ` two\\_a\n\nthree\\_b ` four'), 'one ` two_a\nthree_b ` four');
});

test('a fence opened on a list-item line is tracked and its marker normalized', () => {
  const body = (bullet: string) => [`${bullet} \`\`\`sh`, '  * literal', '  ```', `${bullet} after`].join('\n');
  assert.equal(normalize(body('*')), normalize(body('-')));
  assert.equal(normalize(body('*')), ['- ```sh', '  * literal', '  ```', '- after'].join('\n'));
  assert.notEqual(normalize(body('*')), normalize(body('*').replace('  * literal', '  - literal')));
  const numbered = ['1. ```', '* literal', '   ```', '* after'].join('\n');
  assert.equal(normalize(numbered), ['1. ```', '* literal', '   ```', '- after'].join('\n'));
});

test('an indented code block stays exact, but list continuations do not', () => {
  const code = (command: string) => `Run this:\n\n    echo ${command}\n\n    echo done\n\n* after`;
  assert.notEqual(normalize(code('\\*')), normalize(code('*')));
  assert.equal(normalize(code('\\*')), 'Run this:\n    echo \\*\n\n    echo done\n- after');
  assert.notEqual(normalize('## Heading\n    a\\_b'), normalize('## Heading\n    a_b'));
  // Without a blank line, an indented line continues the paragraph and is prose.
  assert.equal(normalize('Text\n    a\\_b'), 'Text\n    a_b');
  // Indented lines inside a list are list content, still normalized as Linear rewrites them.
  assert.equal(normalize('- item\n\n    * nested\\_one'), normalize('* item\n    - nested_one'));
});

test('angle brackets around any link target are dropped', () => {
  assert.equal(normalize('See [contract](<docs/contract.md>).'), normalize('See [contract](docs/contract.md).'));
  assert.equal(normalize('See [below](<#acceptance-criteria>).'), normalize('See [below](#acceptance-criteria).'));
  assert.notEqual(normalize('See [contract](<docs/other.md>).'), normalize('See [contract](docs/contract.md).'));
});

test('a backtick run with backticks later on the line is a code span, not a fence', () => {
  const body = (bullet: string) => ['```echo```', '', `${bullet} after`].join('\n');
  assert.equal(normalize(body('*')), normalize(body('-')));
  assert.equal(normalize(body('*')), '```echo```\n- after');
  // A tilde fence may carry backticks in its info string.
  assert.equal(normalize(['~~~ `sh`', '* literal', '~~~'].join('\n')), ['~~~ `sh`', '* literal', '~~~'].join('\n'));
});

