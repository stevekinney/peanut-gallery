import { deepEqual, equal, match } from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'scripts', 'compare-workflow-runs.ts');
const step = { name: 'judge', model: 'haiku', effort: 'medium', inputTokens: 100, outputTokens: 20, cachedInputTokens: 10 };
const row = (caseId: string, truth: 'act' | 'quiet', verdict: 'act' | 'quiet' | 'unavailable', extra = {}) => ({ caseId, replicate: 1, truth, verdict, steps: [step], ...extra });

function fixture(baseline: unknown[], candidate: unknown[]) {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-workflow-cost-'));
  const write = (name: string, rows: unknown[]) => { const path = join(root, name); writeFileSync(path, rows.map(item => JSON.stringify(item)).join('\n') + '\n'); return path; };
  return { root, baseline: write('baseline.jsonl', baseline), candidate: write('candidate.jsonl', candidate) };
}
function run(baseline: unknown[], candidate: unknown[]) {
  const files = fixture(baseline, candidate);
  try {
    return spawnSync(process.execPath, [script, '--baseline', files.baseline, '--candidate', files.candidate], { encoding: 'utf8' });
  } finally {
    rmSync(files.root, { recursive: true, force: true });
  }
}

test('reports coverage, misses, false positives, unavailable data, quality, steps, and regressions', () => {
  const result = run([
    row('act-case', 'act', 'act', { costUsd: 0.01, latencyMs: 100, quality: { grounded: true } }),
    row('quiet-case', 'quiet', 'quiet', { costUsd: 0.02, latencyMs: 200 }),
  ], [
    row('act-case', 'act', 'quiet', { costUsd: 0.03, latencyMs: 300, quality: { grounded: false } }),
    row('quiet-case', 'quiet', 'act', { costUsd: 0.04, latencyMs: 400 }),
  ]);
  equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  deepEqual(output.candidate, { total: 2, covered: 2, coverage: 1, unavailable: 0, misses: 1, unresolvedFaults: 0, falsePositives: 1, costUsd: 0.07, latencyMs: 350, quality: { checked: 1, grounded: 0 }, steps: [{ name: 'judge', model: 'haiku', effort: 'medium', runs: 2, inputTokens: 200, outputTokens: 40, cachedInputTokens: 20 }] });
  deepEqual(output.regressions, [
    { caseId: 'act-case', replicate: 1, baseline: 'act', candidate: 'quiet' },
    { caseId: 'quiet-case', replicate: 1, baseline: 'quiet', candidate: 'act' },
  ]);
});

test('keeps missing cost and latency unavailable instead of treating them as zero', () => {
  const result = run([row('a', 'act', 'unavailable')], [row('a', 'act', 'unavailable')]);
  equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  equal(output.baseline.costUsd, null);
  equal(output.baseline.latencyMs, null);
  equal(output.baseline.coverage, 0);
  equal(output.baseline.unavailable, 1);
  equal(output.baseline.misses, 0);
  equal(output.baseline.unresolvedFaults, 1);
});

test('rejects duplicate, unmatched, truth-mismatched, non-finite, and invalid rows', () => {
  const duplicate = run([row('a', 'act', 'act'), row('a', 'act', 'quiet')], [row('a', 'act', 'act')]);
  equal(duplicate.status, 1); match(duplicate.stderr, /duplicate/i);
  const mismatch = run([row('a', 'act', 'act')], [row('b', 'act', 'act')]);
  equal(mismatch.status, 1); match(mismatch.stderr, /identifiers/i);
  const truth = run([row('a', 'act', 'act')], [row('a', 'quiet', 'act')]);
  equal(truth.status, 1); match(truth.stderr, /truth/i);
  const invalid = run([row('a', 'act', 'act', { costUsd: Number.NaN })], [row('a', 'act', 'act')]);
  equal(invalid.status, 1);
});

test('supports multiple replicates and cached-token omission', () => {
  const withoutCache = { name: 'judge', model: 'luna', effort: 'low', inputTokens: 2, outputTokens: 3 };
  const result = run([{ ...row('a', 'quiet', 'quiet'), replicate: 1, steps: [withoutCache] }, { ...row('a', 'quiet', 'quiet'), replicate: 2, steps: [withoutCache] }], [{ ...row('a', 'quiet', 'quiet'), replicate: 1, steps: [withoutCache] }, { ...row('a', 'quiet', 'quiet'), replicate: 2, steps: [withoutCache] }]);
  equal(result.status, 0, result.stderr);
  equal(JSON.parse(result.stdout).candidate.steps[0].cachedInputTokens, null);
});

test('rejects empty experiments and keeps partial token telemetry unknown', () => {
  equal(run([], []).status, 1);
  const incomplete = { name: 'judge', model: 'haiku', effort: 'low' };
  const rows = [
    { ...row('a', 'act', 'unavailable'), steps: [incomplete] },
    { ...row('b', 'quiet', 'quiet'), steps: [{ ...incomplete, inputTokens: 50, cachedInputTokens: 5, outputTokens: 4 }] },
  ];
  const result = run(rows, rows);
  equal(result.status, 0, result.stderr);
  const totals = JSON.parse(result.stdout).baseline.steps[0];
  deepEqual([totals.inputTokens, totals.cachedInputTokens, totals.outputTokens], [null, null, null]);
});
