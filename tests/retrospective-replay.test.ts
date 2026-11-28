import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = fileURLToPath(new URL('../plugin/skills/retrospective/scripts/check-replay.ts', import.meta.url));
const regressions = ['escaped', 'attempt'];
const control = { id: 'control', fresh: true, expected: [1], actual: [[1], [1], [1]] };
const escaped = { id: 'fresh-boundary', fresh: true, expected: [1], actual: [[1], [], [1]] };
const attempt = { id: 'fresh-order', fresh: true, expected: [1], actual: [[1], [1], []] };

function run(cases: unknown[], variants = regressions) {
  const result = spawnSync(process.execPath, [checker], { input: JSON.stringify({ regressions: variants, cases }), encoding: 'utf8' });
  return { status: result.status, ...JSON.parse(result.stdout) };
}

test('accepts a common clean control and a fresh witness for each regression', () => {
  assert.equal(run([control, escaped, attempt]).status, 0);
});

test('holds missing controls, old-only witnesses, incorrect repaired output and incomplete measurements', () => {
  assert.equal(run([escaped, attempt]).cleanControl, false);
  assert.deepEqual(run([control, { ...escaped, fresh: false }, attempt]).missingWitnesses, ['escaped']);
  assert.equal(run([control, escaped, attempt, { id: 'bad', fresh: true, expected: [], actual: [[1], [], []] }]).status, 1);
  assert.equal(run([{ ...control, actual: [[1], [1]] }]).status, 2);
  assert.equal(run([control, control]).status, 2);
  assert.equal(run([control], ['failed', 'failed']).status, 2);
});
