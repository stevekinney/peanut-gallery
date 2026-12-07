import { deepEqual, equal } from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'scripts', 'replay-evaluation.ts');
const suite = { id: 'fixture', kind: 'planning', cases: 'cases.json', expected: 'expected.json', source: 'fixture', count: 2, examples: ['case-a', 'case-b'] };

function fixture(t: import('node:test').TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-replay-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'screenshots'));
  writeFileSync(join(root, 'screenshots/reference.png'), 'fixture');
  writeFileSync(join(root, 'cases.json'), JSON.stringify([
    { id: 'case-a', packet: 'private input', source: 'private source' },
    { id: 'case-b', mode: 'sweep', image: 'screenshots/reference.png', viewport: { width: 320, height: 480 }, context: 'visual context', split: 'holdout', reason: 'pass' },
  ]));
  writeFileSync(join(root, 'expected.json'), JSON.stringify([{ id: 'case-a', result: 'pass' }, { id: 'case-b', result: 'pass' }]));
  writeFileSync(join(root, 'observations.json'), JSON.stringify([{ id: 'case-a', result: 'pass' }, { id: 'case-b', result: 'fail' }]));
  writeFileSync(join(root, 'inventory.json'), JSON.stringify({ version: 1, suites: [suite] }));
  return root;
}

test('blinds source and expected fields while retaining the packet', t => {
  const root = fixture(t);
  const result = spawnSync(process.execPath, [script, '--inventory', join(root, 'inventory.json'), '--corpus', root, '--suite', 'fixture', '--case', 'case-a', '--blind'], { encoding: 'utf8' });
  deepEqual(JSON.parse(result.stdout), { id: 'case-a', packet: 'private input' });
  const visual = spawnSync(process.execPath, [script, '--inventory', join(root, 'inventory.json'), '--corpus', root, '--suite', 'fixture', '--case', 'case-b', '--blind'], { encoding: 'utf8' });
  deepEqual(JSON.parse(visual.stdout), { id: 'case-b', packet: { mode: 'sweep', image: realpathSync(join(root, 'screenshots/reference.png')), viewport: { width: 320, height: 480 }, context: 'visual context' } });
});

test('scores observations against a separate answer key', t => {
  const root = fixture(t);
  const result = spawnSync(process.execPath, [script, '--inventory', join(root, 'inventory.json'), '--corpus', root, '--suite', 'fixture', '--observations', join(root, 'observations.json')], { encoding: 'utf8' });
  const score = JSON.parse(result.stdout);
  equal(score.total, 2);
  equal(score.correct, 1);
});

test('rejects duplicate predictions instead of silently overwriting a case', t => {
  const root = fixture(t);
  writeFileSync(join(root, 'observations.json'), JSON.stringify([{ id: 'case-a', result: 'pass' }, { id: 'case-a', result: 'fail' }]));
  const result = spawnSync(process.execPath, [script, '--inventory', join(root, 'inventory.json'), '--corpus', root, '--suite', 'fixture', '--observations', join(root, 'observations.json')], { encoding: 'utf8' });
  equal(result.status, 1);
});

test('checks declared case counts and concrete IDs against the corpus', t => {
  const root = fixture(t);
  const inventory = { version: 1, suites: [{ ...suite, count: 3 }] };
  writeFileSync(join(root, 'cases.json'), JSON.stringify([{ id: 'case-a' }, { id: 'case-b' }]));
  writeFileSync(join(root, 'inventory.json'), JSON.stringify(inventory));
  const result = spawnSync(process.execPath, [script, '--inventory', join(root, 'inventory.json'), '--corpus', root, '--suite', 'fixture', '--check'], { encoding: 'utf8' });
  equal(result.status, 1);
});

test('rejects duplicate inventory suite IDs', t => {
  const root = fixture(t);
  const path = join(root, 'inventory.json');
  writeFileSync(path, JSON.stringify({ version: 1, suites: [suite, suite] }));
  const result = spawnSync(process.execPath, [script, '--inventory', path, '--corpus', '/tmp', '--suite', 'fixture', '--check'], { encoding: 'utf8' });
  equal(result.status, 1);
});

test('finding intake replays through the public evaluator', () => {
  const result = spawnSync(process.execPath, [script, '--suite', 'finding-intake-trials', '--check'], { encoding: 'utf8' });
  equal(result.status, 0, result.stderr);
  deepEqual(JSON.parse(result.stdout), { suite: 'finding-intake-trials', cases: 7, labels: ['act', 'quiet'] });
});

test('every shipped skill and reviewer has a synthetic fault, a clean control, and grading witnesses', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const components = [...readdirSync(join(root, 'plugin/skills')),
    ...readdirSync(join(root, 'plugin/agents')).map(file => file.replace(/\.md$/, ''))].sort();
  const trials: Array<{ component: string; packet: string; reason: string; witness: string }> =
    // workflow-trials.json is frozen: recorded study receipts are keyed to it. Later components add their trials beside it.
    ['workflow-trials.json', 'workflow-trials-added.json']
      .flatMap(file => JSON.parse(readFileSync(join(root, 'evaluations', file), 'utf8')));
  // Trials for components that were renamed or removed stay in the corpus: recorded study receipts refer to them.
  const covered = new Set(trials.map(trial => trial.component));
  deepEqual(components.filter(component => !covered.has(component)), []);
  for (const component of components) {
    const pair = trials.filter(trial => trial.component === component);
    deepEqual(pair.map(trial => trial.reason).sort(), ['act', 'quiet']);
    equal(pair.every(trial => trial.packet.trim() && trial.witness.trim()), true);
  }
});
