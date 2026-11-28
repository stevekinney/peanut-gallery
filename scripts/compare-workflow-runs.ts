import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type Verdict = 'act' | 'quiet' | 'unavailable';
export type Truth = Exclude<Verdict, 'unavailable'>;
export type Step = {
  name: string;
  model: string;
  effort: string;
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
};
export type Run = {
  caseId: string;
  replicate: number;
  truth: Truth;
  verdict: Verdict;
  quality?: { grounded?: boolean };
  costUsd?: number;
  latencyMs?: number;
  steps: Step[];
};
export type Identifier = { caseId: string; replicate: number };

const verdicts = new Set(['act', 'quiet', 'unavailable']);

function invalid(message: string): never { throw new Error(message); }
function finite(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid(`${label} must be a finite non-negative number.`);
  return value;
}

export function parseRun(value: unknown, line: number): Run {
  if (!value || typeof value !== 'object') invalid(`Line ${line} is not an object.`);
  const row = value as Record<string, unknown>;
  if (typeof row.caseId !== 'string' || !row.caseId) invalid(`Line ${line} has no caseId.`);
  if (!Number.isInteger(row.replicate) || (row.replicate as number) < 0) invalid(`Line ${line} has an invalid replicate.`);
  if (!verdicts.has(row.verdict as string) || !['act', 'quiet'].includes(row.truth as string)) invalid(`Line ${line} has an invalid truth or verdict.`);
  if (!Array.isArray(row.steps)) invalid(`Line ${line} has no steps array.`);
  const steps = row.steps.map((raw, index) => {
    if (!raw || typeof raw !== 'object') invalid(`Line ${line} step ${index} is invalid.`);
    const step = raw as Record<string, unknown>;
    for (const key of ['name', 'model', 'effort']) if (typeof step[key] !== 'string' || !step[key]) invalid(`Line ${line} step ${index} has no ${key}.`);
    const parsed: Step = { name: step.name as string, model: step.model as string, effort: step.effort as string };
    for (const key of ['inputTokens', 'outputTokens', 'cachedInputTokens'] as const) {
      if (step[key] === undefined) continue;
      const tokens = finite(step[key], `Line ${line} ${key}`);
      if (!Number.isSafeInteger(tokens)) invalid(`Line ${line} token count must be an integer.`);
      parsed[key] = tokens;
    }
    if (parsed.cachedInputTokens !== undefined && parsed.inputTokens !== undefined && parsed.cachedInputTokens > parsed.inputTokens) {
      invalid(`Line ${line} cached tokens exceed total input tokens.`);
    }
    return parsed;
  });
  const parsed: Run = { caseId: row.caseId as string, replicate: row.replicate as number, truth: row.truth as Truth, verdict: row.verdict as Verdict, steps };
  if (row.costUsd !== undefined) parsed.costUsd = finite(row.costUsd, `Line ${line} costUsd`);
  if (row.latencyMs !== undefined) parsed.latencyMs = finite(row.latencyMs, `Line ${line} latencyMs`);
  if (row.quality !== undefined) {
    if (!row.quality || typeof row.quality !== 'object' || typeof (row.quality as Record<string, unknown>).grounded !== 'boolean') invalid(`Line ${line} quality.grounded must be boolean.`);
    parsed.quality = { grounded: (row.quality as { grounded: boolean }).grounded };
  }
  return parsed;
}

export function readRuns(path: string): Run[] {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean);
  if (!lines.length) invalid('The run file is empty.');
  const seen = new Set<string>();
  return lines.map((line, index) => {
    const run = parseRun(JSON.parse(line), index + 1);
    const key = `${run.caseId}\u0000${run.replicate}`;
    if (seen.has(key)) invalid(`Duplicate run identifier: ${run.caseId}/${run.replicate}.`);
    seen.add(key);
    return run;
  });
}

function summarize(runs: Run[]) {
  const covered = runs.filter(run => run.verdict !== 'unavailable');
  const quality = runs.filter(run => run.quality?.grounded !== undefined);
  const steps = new Map<string, { name: string; model: string; effort: string; runs: number; inputTokens: number | null; outputTokens: number | null; cachedInputTokens: number | null }>();
  for (const run of runs) for (const step of run.steps) {
    const key = `${step.name}\u0000${step.model}\u0000${step.effort}`;
    const current = steps.get(key) ?? { name: step.name, model: step.model, effort: step.effort, runs: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
    current.runs++;
    for (const field of ['inputTokens', 'outputTokens', 'cachedInputTokens'] as const) {
      const previous = current[field];
      const count = step[field];
      current[field] = previous !== null && count !== undefined ? previous + count : null;
    }
    steps.set(key, current);
  }
  return {
    total: runs.length,
    covered: covered.length,
    coverage: runs.length ? covered.length / runs.length : 1,
    unavailable: runs.length - covered.length,
    misses: runs.filter(run => run.truth === 'act' && run.verdict === 'quiet').length,
    unresolvedFaults: runs.filter(run => run.truth === 'act' && run.verdict === 'unavailable').length,
    falsePositives: runs.filter(run => run.truth === 'quiet' && run.verdict === 'act').length,
    costUsd: runs.every(run => run.costUsd !== undefined) ? runs.reduce((sum, run) => sum + (run.costUsd ?? 0), 0) : null,
    latencyMs: runs.every(run => run.latencyMs !== undefined) ? runs.reduce((sum, run) => sum + (run.latencyMs ?? 0), 0) / (runs.length || 1) : null,
    quality: { checked: quality.length, grounded: quality.filter(run => run.quality?.grounded).length },
    steps: [...steps.values()],
  };
}

export function compareWorkflowRuns(baseline: Run[], candidate: Run[]) {
  const baseKeys = new Set(baseline.map(run => `${run.caseId}\u0000${run.replicate}`));
  const candidateKeys = new Set(candidate.map(run => `${run.caseId}\u0000${run.replicate}`));
  if (baseKeys.size !== candidateKeys.size || [...baseKeys].some(key => !candidateKeys.has(key))) invalid('Baseline and candidate identifiers do not match.');
  const byKey = new Map(candidate.map(run => [`${run.caseId}\u0000${run.replicate}`, run]));
  for (const run of baseline) if (byKey.get(`${run.caseId}\u0000${run.replicate}`)?.truth !== run.truth) invalid(`Truth differs for ${run.caseId}/${run.replicate}.`);
  const regressions: Array<Identifier & { baseline: Verdict; candidate: Verdict }> = [];
  for (const run of baseline) {
    const next = byKey.get(`${run.caseId}\u0000${run.replicate}`)!;
    const wasCorrect = run.verdict === run.truth;
    if (wasCorrect && next.verdict !== next.truth) regressions.push({ caseId: run.caseId, replicate: run.replicate, baseline: run.verdict, candidate: next.verdict });
  }
  return { baseline: summarize(baseline), candidate: summarize(candidate), regressions };
}

function argument(name: string) { const index = process.argv.indexOf(name); return index >= 0 ? process.argv[index + 1] : undefined; }
if (process.argv[1]?.endsWith('compare-workflow-runs.ts')) {
  try {
    const baseline = argument('--baseline');
    const candidate = argument('--candidate');
    if (!baseline || !candidate) invalid('Pass --baseline and --candidate JSONL paths.');
    console.log(JSON.stringify(compareWorkflowRuns(readRuns(resolve(baseline)), readRuns(resolve(candidate))), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
