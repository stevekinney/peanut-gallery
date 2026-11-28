import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareWorkflowRuns, parseRun, type Run } from './compare-workflow-runs.ts';

type Case = { id: string; component: string; family?: string; reason: 'act' | 'quiet' };
type Receipt = {
  id: string; packet: string; split: string; replicate: number; requestedModel: string;
  expected: boolean[]; observed: boolean[]; usage: { costUsd?: number; inputTokens?: number; outputTokens?: number };
};

const file = process.argv[2];
if (!file) throw new Error('Supply the numerical workflow screen receipts as a JSONL file.');
const receipts: Receipt[] = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
const byId = new Map(receipts.map(row => [row.id, row]));
assert.equal(byId.size, receipts.length, 'Duplicate receipt');
const gemini = 'google/gemini-2.5-flash-lite';
const haiku = 'anthropic/claude-haiku-4.5';
const used = new Set<string>();
for (const [split, filename, replicates] of [
  ['workflow', 'workflow-trials.json', 1], ['workflow-holdout', 'workflow-screen-holdouts.json', 2],
] as const) {
  const cases: Case[] = JSON.parse(readFileSync(new URL('../evaluations/' + filename, import.meta.url), 'utf8'));
  for (let replicate = 1; replicate <= replicates; replicate++) {
    const policies: Record<string, Run[]> = { original: [], focused: [], compact: [], haiku: [], conditional: [] };
    for (const entry of cases) {
      function read(arm: string, model: string) {
        const id = 'rescreen-' + arm + '-' + split + '-' + model.replace('/', '_') + '-' + entry.id + '-batch-0-r' + replicate;
        const row = byId.get(id);
        assert.ok(row, 'Missing ' + id);
        assert.deepEqual(row.expected, [entry.reason === 'act']);
        assert.equal(row.packet, entry.id);
        assert.equal(row.replicate, replicate);
        assert.equal(row.split, split);
        assert.equal(row.requestedModel, model);
        assert.ok(row.observed.length === 0 || (row.observed.length === 1 && typeof row.observed[0] === 'boolean'));
        used.add(id);
        const verdict = !row.observed.length ? 'unavailable' : row.observed[0] ? 'act' : 'quiet';
        return parseRun({ caseId: entry.id, replicate, truth: entry.reason, verdict, costUsd: row.usage.costUsd,
          steps: [{ name: arm, model, effort: 'provider default', inputTokens: row.usage.inputTokens, outputTokens: row.usage.outputTokens }] }, 0);
      }
      const compact = read('compact', gemini);
      const second = read('focused', haiku);
      const eligible = ['setup', 'codex', 'delivery'].includes(entry.component);
      const confirm = eligible && compact.verdict !== 'act';
      policies.original.push(read('original', gemini));
      policies.focused.push(read('focused', gemini));
      policies.compact.push(compact);
      policies.haiku.push(second);
      policies.conditional.push(confirm ? { ...second, steps: [...compact.steps, ...second.steps],
        costUsd: compact.costUsd === undefined || second.costUsd === undefined ? undefined : compact.costUsd + second.costUsd } : compact);
    }
    for (const [name, runs] of Object.entries(policies)) {
      const { candidate, regressions } = compareWorkflowRuns(policies.original, runs);
      const fixes = runs.filter((run, i) => run.verdict === run.truth && policies.original[i].verdict !== run.truth);
      console.log(JSON.stringify({ split, replicate, name, correct: runs.filter(run => run.verdict === run.truth).length,
        fixes: fixes.map(run => run.caseId), regressions: regressions.map(run => run.caseId),
        calls: runs.reduce((sum, run) => sum + run.steps.length, 0), ...candidate }));
    }
  }
}
assert.equal(used.size, receipts.length, 'Unexpected receipts outside the evaluation');
