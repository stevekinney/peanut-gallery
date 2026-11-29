import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planBatch, type Issue } from '../plugin/skills/delivery/scripts/plan-batch.ts';

const issue = (id: string, paths = [id], extra: Partial<Issue> = {}) => ({
  id, state: 'Ready', priority: 2, blockers: [], paths, claimed: false, ...extra,
});

test('selects by critical chain, priority, milestone and stable id', () => {
  const result = planBatch({ capacity: 2, issues: [
    issue('later', ['later'], { priority: 0, milestone: '2027-01-01' }),
    issue('chain', ['chain'], { priority: 4 }),
    issue('child', ['child'], { blockers: ['chain'], priority: 4 }),
    issue('same', ['same'], { priority: 0, milestone: '2026-01-01' }),
  ] });
  assert.deepEqual(result.batches, [['chain', 'same'], ['child', 'later']]);
  assert.equal(result.next, 'chain');
});

test('holds unknown blockers, non-Done dependencies, cycles and claimed overlaps', () => {
  const result = planBatch({ capacity: 3, issues: [
    issue('unknown', ['a'], { blockers: ['external'] }),
    issue('cancelled', ['b'], { state: 'Canceled' }),
    issue('waiting', ['c'], { blockers: ['cancelled'] }),
    issue('cycle-a', ['d'], { blockers: ['cycle-b'] }),
    issue('cycle-b', ['e'], { blockers: ['cycle-a'] }),
    issue('active', ['src'], { claimed: true }),
    issue('overlap', ['src/file.ts']),
    issue('safe', ['other.ts']),
  ] });
  assert.deepEqual(result.batches, [['safe']]);
  assert.deepEqual(result.blocked.unknown, ['unknown-blocker:external']);
  assert.deepEqual(result.blocked['cycle-a'], ['blocker-not-done:cycle-b', 'dependency-cycle']);
  assert.deepEqual(result.blocked.overlap, ['conflict:active']);
});

test('allows Done blockers, ancestor conflicts and conservatively serializes unknown scope', () => {
  const result = planBatch({ capacity: 3, issues: [
    issue('done', ['src/base.ts'], { state: 'Done' }),
    issue('dependent', ['src/feature.ts'], { blockers: ['done'] }),
    issue('ancestor', ['src']),
    issue('unknown-scope'),
    issue('unrelated', ['docs/readme.md']),
  ] });
  assert.deepEqual(result.batches, [['ancestor', 'unknown-scope', 'unrelated'], ['dependent']]);
});

test('lets an out-of-scope Done context row satisfy a dependency', () => {
  const result = planBatch({ capacity: 1, issues: [
    issue('external-done', ['vendor/contract'], { state: 'Done', inScope: false }),
    issue('DEMO-2', ['src/demo.ts'], { blockers: ['external-done'] }),
  ] });
  assert.deepEqual(result.batches, [['DEMO-2']]);
});

test('re-ranks newly unblocked work and is independent of input order', () => {
  const issues = [
    issue('foundation', ['src/foundation.ts'], { priority: 2 }),
    issue('urgent-follow-up', ['src/follow-up.ts'], { priority: 1, blockers: ['foundation'] }),
    issue('background', ['docs/background.md'], { priority: 4 }),
  ];
  const first = planBatch({ capacity: 1, issues });
  const reversed = planBatch({ capacity: 1, issues: [...issues].reverse() });
  assert.deepEqual(first, reversed);
  assert.deepEqual(first.batches, [['foundation'], ['urgent-follow-up'], ['background']]);
  assert.deepEqual(first.eligible, ['foundation']);
});

test('serializes filesystem aliases and ignores out-of-scope dependents when ranking', () => {
  const cases = [
    issue('active', ['src/Café'], { state: 'In Progress', inScope: false }),
    issue('alias', ['src/cafe\u0301/file']),
    issue('a'), issue('z'), issue('external', ['vendor'], { inScope: false, blockers: ['z'] }),
  ];
  const result = planBatch({ capacity: 2, issues: cases });
  assert.deepEqual(result.blocked.alias, ['conflict:active']);
  assert.equal(result.next, 'a');
});

test('unknown scopes and full capacity cannot produce an unsafe dispatch', () => {
  const active = issue('busy', ['unrelated'], { state: 'In Progress' });
  for (const path of ['', ' /outside', '*.ts', 'C:\\code']) {
    assert.equal(planBatch({ capacity: 2, issues: [active, issue('candidate', [path])] }).next, null);
  }
  assert.deepEqual(planBatch({ capacity: 1, issues: [active, issue('candidate')] }).blocked.candidate, ['capacity-held']);
});

test('a completed prerequisite breaks a historical dependency cycle', () => {
  const result = planBatch({ capacity: 1, issues: [
    issue('completed', ['api'], { state: 'Done', blockers: ['ready'] }),
    issue('ready', ['ui'], { blockers: ['completed'] }),
  ] });
  assert.equal(result.next, 'ready');
  assert.deepEqual(result.blocked, {});
});

test('Duplicate releases capacity and paths while its dependents stay held', () => {
  const result = planBatch({ capacity: 1, issues: [
    issue('duplicate', ['shared'], { state: 'Duplicate', claimed: true }),
    issue('waiting', ['other'], { blockers: ['duplicate'] }),
    issue('independent', ['shared']),
  ] });
  assert.deepEqual(result.batches, [['independent']]);
  assert.deepEqual(result.blocked.waiting, ['blocker-not-done:duplicate']);
});
