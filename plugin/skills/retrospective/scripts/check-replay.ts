import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function check(matrix: unknown) {
  if (!object(matrix) || !Array.isArray(matrix.regressions) || !matrix.regressions.length ||
      !matrix.regressions.every(nonempty) || new Set(matrix.regressions).size !== matrix.regressions.length ||
      !Array.isArray(matrix.cases) || !matrix.cases.length) throw new Error('Supply distinct regression names and measured cases.');
  const regressions: string[] = matrix.regressions;
  const ids = new Set<string>();
  const missing = new Set(regressions);
  const wrongRepairedOutput: string[] = [];
  let cleanControl = false;
  for (const row of matrix.cases) {
    if (!object(row) || !nonempty(row.id) || ids.has(row.id) || typeof row.fresh !== 'boolean' ||
        !Object.hasOwn(row, 'expected') || !Array.isArray(row.actual) || row.actual.length !== regressions.length + 1) {
      throw new Error('Each distinct case needs freshness, expected output, and actual outputs for the repair and every regression in order.');
    }
    ids.add(row.id);
    const [repaired, ...historical] = row.actual;
    if (!isDeepStrictEqual(repaired, row.expected)) {
      wrongRepairedOutput.push(row.id);
      continue;
    }
    const matches = historical.map(result => isDeepStrictEqual(result, row.expected));
    if (matches.every(Boolean)) cleanControl = true;
    if (row.fresh) matches.forEach((match, index) => { if (!match) missing.delete(regressions[index]); });
  }
  return { passed: cleanControl && !missing.size && !wrongRepairedOutput.length, cleanControl,
    missingWitnesses: [...missing], wrongRepairedOutput };
}

try {
  const result = check(JSON.parse(readFileSync(0, 'utf8')));
  console.log(JSON.stringify(result));
  process.exitCode = result.passed ? 0 : 1;
} catch (error) {
  console.log(JSON.stringify({ passed: false, error: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 2;
}
