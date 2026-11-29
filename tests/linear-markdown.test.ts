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
