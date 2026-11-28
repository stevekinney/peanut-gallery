import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const identity = ['route', 'state', 'fixture', 'viewport', 'theme'] as const;
const checks = ['geometry', 'interaction', 'accessibility'] as const;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function file(directory: string, value: unknown): boolean {
  return text(value) && statSync(resolve(directory, value), { throwIfNoEntry: false })?.isFile() === true;
}

function index(value: unknown, description: string) {
  if (!Array.isArray(value) || !value.length) throw new Error(description + ' needs at least one case.');
  const cases = new Map<string, Record<string, unknown>>();
  for (const row of value) {
    if (!record(row) || !text(row.id) || cases.has(row.id) ||
        !identity.every(field => text(row[field])) ||
        !/^[1-9]\d*x[1-9]\d*$/.test(String(row.viewport)) ||
        (row.theme !== 'light' && row.theme !== 'dark')) {
      throw new Error(description + ' requires unique case IDs, route, state, fixture, WIDTHxHEIGHT and light or dark theme.');
    }
    cases.set(row.id, row);
  }
  return cases;
}

function check(plan: unknown, receipt: unknown, revision: string, directory: string) {
  if (!record(plan) || !record(receipt) || !/^[0-9a-f]{40}$/.test(revision) ||
      typeof plan.before !== 'string' || !/^[0-9a-f]{40}$/.test(plan.before) || plan.before === revision) {
    throw new Error('Supply a plan with the prior revision and a distinct, full repaired revision.');
  }
  const expected = index(plan.cases, 'Plan');
  const actual = index(receipt.cases, 'Receipt');
  const blockers: string[] = [];
  if (receipt.revision !== revision) blockers.push('Receipt names a different candidate.');
  for (const id of actual.keys()) {
    if (!expected.has(id)) blockers.push(id + ': case is absent from the repair plan.');
  }
  for (const [id, planned] of expected) {
    const observed = actual.get(id);
    if (!observed || !identity.every(field => observed[field] === planned[field])) {
      blockers.push(id + ': missing or mismatched state evidence.');
      continue;
    }
    for (const name of checks) {
      const result = observed[name];
      if (!record(result) || result.exit !== 0 || !text(result.command) ||
          !text(result.observation) || !file(directory, result.artifact)) {
        blockers.push(id + ': ' + name + ' needs a passing command, observation and existing artifact.');
      }
    }
    if (!file(directory, observed.capture)) blockers.push(id + ': full-screen capture is missing.');
    const review = observed.review;
    if (!record(review) || review.verdict !== 'pass' || !text(review.reviewer) ||
        !text(review.observation) || review.capture !== observed.capture ||
        !file(directory, review.artifact)) {
      blockers.push(id + ': full-screen review needs a passing verdict on this capture.');
    }
  }
  return { passed: blockers.length === 0, revision, cases: expected.size, blockers };
}

try {
  const [plan, receipt, revision, ...extra] = process.argv.slice(2);
  if (!plan || !receipt || !revision || extra.length) {
    throw new Error('Usage: node check-repair.ts <repair-plan.json> <repair-receipt.json> <repaired-sha>');
  }
  const result = check(JSON.parse(readFileSync(plan, 'utf8')), JSON.parse(readFileSync(receipt, 'utf8')),
    revision, dirname(resolve(receipt)));
  console.log(JSON.stringify(result));
  process.exitCode = result.passed ? 0 : 1;
} catch (error) {
  console.log(JSON.stringify({ passed: false, error: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 2;
}
