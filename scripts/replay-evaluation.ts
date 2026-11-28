import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
type Suite = { id: string; cases: string; count: number; expected?: string; checkout?: boolean };
type Row = { id: string; packet?: string; image?: string; reference?: string; mode?: string;
  context?: string; viewport?: { width: number; height: number }; reason?: string; result?: string;
  split?: string; component?: string };

function read(path: string) { return JSON.parse(readFileSync(path, 'utf8')); }

function inside(root: string, filename: string): string {
  const file = realpathSync(resolve(root, filename));
  const path = relative(realpathSync(root), file);
  if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path) || !statSync(file).isFile()) {
    throw new Error('Expected a file inside the selected corpus');
  }
  return file;
}

function rowsById(rows: Row[]): Map<string, Row> {
  if (!Array.isArray(rows)) throw new Error('Expected a case array');
  const result = new Map<string, Row>();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || result.has(row.id)) throw new Error('Missing or duplicate ID');
    result.set(row.id, row);
  }
  return result;
}

function packet(row: Row, directory: string) {
  if (typeof row.packet === 'string' && row.packet.trim()) return { id: row.id, packet: row.packet };
  if (!row.image || !row.mode || !row.viewport?.width || !row.viewport.height) throw new Error('Incomplete visual case');
  return { id: row.id, packet: { mode: row.mode, image: inside(directory, row.image),
    viewport: row.viewport, context: row.context, reference: row.reference && inside(directory, row.reference) } };
}

function main() {
  const { values } = parseArgs({ options: { inventory: { type: 'string' }, corpus: { type: 'string' },
    suite: { type: 'string' }, split: { type: 'string' }, component: { type: 'string' }, list: { type: 'boolean' },
    case: { type: 'string' }, blind: { type: 'boolean' }, check: { type: 'boolean' }, observations: { type: 'string' } } });
  const catalog = read(values.inventory ?? join(repository, 'evaluations/inventory.json'));
  const suites: Suite[] = catalog.suites;
  if (catalog.version !== 1 || !Array.isArray(suites) || !suites.length ||
      new Set(suites.map(suite => suite.id)).size !== suites.length) throw new Error('Invalid suite inventory');
  if (values.list && !values.suite) return suites.map(({ id, count }) => ({ id, count }));
  const suite = suites.find(entry => entry.id === values.suite);
  if (!suite) throw new Error('Choose a suite from --list');
  const root = suite.checkout ? repository : values.corpus ?? join(repository, 'evaluations/corpus');
  const source = inside(root, suite.cases);
  const cases = rowsById(read(source));
  if (cases.size !== suite.count) throw new Error('Case count differs from inventory');
  const selected = [...cases.values()].filter(row => (!values.split || row.split === values.split) &&
    (!values.component || row.component === values.component));
  if (!selected.length) throw new Error('No matching cases');
  const ids = new Set(selected.map(row => row.id));
  if (values.list) return [...ids];
  if (values.case !== undefined) {
    if (!ids.has(values.case)) throw new Error('Unknown case in this selection');
    return packet(cases.get(values.case)!, dirname(source));
  }
  const keys = suite.expected ? rowsById(read(inside(root, suite.expected))) : cases;
  const expected = new Map<string, string>();
  for (const row of selected) {
    packet(row, dirname(source));
    const key = keys.get(row.id);
    const label = suite.expected ? key?.result : key?.reason;
    if (typeof label !== 'string' || !label) throw new Error('Missing expected label for ' + row.id);
    expected.set(row.id, label);
  }
  if (values.check) return { suite: suite.id, cases: selected.length, labels: [...new Set(expected.values())].sort() };
  if (!values.observations) throw new Error('Choose --list, --check, --case ID, or --observations FILE');
  const observations = rowsById(read(values.observations));
  if (!observations.size) throw new Error('Expected at least one prediction');
  const rows = [...observations.values()].map(({ id, result }) => {
    if (!expected.has(id) || typeof result !== 'string' || !result) throw new Error('Invalid prediction or unknown case');
    return { id, result, expected: expected.get(id), correct: result === expected.get(id) };
  });
  return { available: selected.length, total: rows.length, correct: rows.filter(row => row.correct).length, rows };
}

try { console.log(JSON.stringify(main(), null, 2)); }
catch (error) { console.error(error instanceof Error ? error.message : 'Replay failed'); process.exitCode = 1; }
