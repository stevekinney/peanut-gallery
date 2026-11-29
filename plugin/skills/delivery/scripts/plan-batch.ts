import { readFileSync } from 'node:fs';

export type Issue = {
  id: string;
  state: string;
  priority: number;
  blockers: string[];
  paths: string[];
  claimed: boolean;
  milestone?: string;
  risk?: boolean;
  readySince?: string;
  inScope?: boolean;
};

export type BatchInput = { issues: Issue[]; capacity: number };
export type BatchPlan = {
  next: string | null;
  batches: string[][];
  forecast: string[][];
  eligible: string[];
  blocked: Record<string, string[]>;
};

const closed = new Set(['Done', 'Canceled', 'Duplicate']);
const completed = (issue: Issue | undefined) => issue?.state === 'Done';

function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (parts.length) parts.pop(); else return '.'; }
    else parts.push(part);
  }
  // Conservatively serialize aliases on case-insensitive and Unicode-normalizing filesystems.
  return parts.join('/').normalize('NFC').toLowerCase() || '.';
}

function unknownPath(path: string): boolean {
  return !path.trim() || path !== path.trim() || path.includes('\\') || path.startsWith('/') || /^[A-Za-z]:[\\/]/u.test(path) || /[*?{}[\]]/u.test(path);
}

function dateKey(value: string | undefined): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

function pathOverlap(left: Issue, right: Issue): boolean {
  if (!left.paths.length || !right.paths.length || left.paths.some(unknownPath) || right.paths.some(unknownPath)) return true;
  return left.paths.some(leftPath => right.paths.some(rightPath => {
    const a = normalizePath(leftPath);
    const b = normalizePath(rightPath);
    return a === '.' || b === '.' || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
  }));
}

function validate(input: unknown): BatchInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a JSON object');
  const value = input as Record<string, unknown>;
  if (!Array.isArray(value.issues) || !Number.isSafeInteger(value.capacity) || Number(value.capacity) < 1) {
    throw new Error('Expected issues array and positive integer capacity');
  }
  const ids = new Set<string>();
  const issues = value.issues.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Invalid issue at index ${index}`);
    const issue = raw as Record<string, unknown>;
    const id = issue.id;
    const priority = issue.priority;
    if (typeof id !== 'string' || !id || ids.has(id)) throw new Error(`Invalid or duplicate issue id at index ${index}`);
    if (typeof issue.state !== 'string' || typeof priority !== 'number' || !Number.isInteger(priority) || priority < 0 || priority > 4 ||
      !Array.isArray(issue.blockers) || !issue.blockers.every(item => typeof item === 'string') ||
      !Array.isArray(issue.paths) || !issue.paths.every(item => typeof item === 'string') || typeof issue.claimed !== 'boolean') {
      throw new Error(`Invalid issue fields for ${id}`);
    }
    for (const optional of ['milestone', 'readySince'] as const) {
      if (optional in issue && issue[optional] !== undefined && typeof issue[optional] !== 'string') throw new Error(`Invalid optional field ${optional} for ${id}`);
      if (typeof issue[optional] === 'string' && !Number.isFinite(Date.parse(issue[optional]))) throw new Error(`Invalid date ${optional} for ${id}`);
    }
    if ('risk' in issue && issue.risk !== undefined && typeof issue.risk !== 'boolean') throw new Error(`Invalid optional field risk for ${id}`);
    if ('inScope' in issue && issue.inScope !== undefined && typeof issue.inScope !== 'boolean') throw new Error(`Invalid optional field inScope for ${id}`);
    ids.add(id);
    return {
      id,
      state: issue.state as string,
      priority,
      blockers: issue.blockers as string[],
      paths: issue.paths as string[],
      claimed: issue.claimed as boolean,
      ...(typeof issue.milestone === 'string' ? { milestone: issue.milestone } : {}),
      ...(typeof issue.risk === 'boolean' ? { risk: issue.risk } : {}),
      ...(typeof issue.readySince === 'string' ? { readySince: issue.readySince } : {}),
      ...(typeof issue.inScope === 'boolean' ? { inScope: issue.inScope } : {}),
    };
  });
  return { issues, capacity: value.capacity as number };
}

function orderIssues(issues: Issue[], chain: Map<string, number>): Issue[] {
  return [...issues].sort((a, b) =>
    (a.priority === 0 ? 5 : a.priority) - (b.priority === 0 ? 5 : b.priority) ||
    (chain.get(b.id) ?? 0) - (chain.get(a.id) ?? 0) ||
    dateKey(a.milestone) - dateKey(b.milestone) ||
    Number(Boolean(b.risk)) - Number(Boolean(a.risk)) ||
    dateKey(a.readySince) - dateKey(b.readySince) ||
    a.id.localeCompare(b.id));
}

export function planBatch(rawInput: unknown): BatchPlan {
  const input = validate(rawInput);
  const byId = new Map(input.issues.map(issue => [issue.id, issue]));
  const blocked = new Map<string, Set<string>>();
  const waiting = new Map<string, Set<string>>();
  const addBlocked = (id: string, reason: string) => {
    const reasons = blocked.get(id) ?? new Set<string>();
    reasons.add(reason);
    blocked.set(id, reasons);
  };

  for (const issue of input.issues) {
    if (closed.has(issue.state)) continue;
    if (issue.inScope === false) continue;
    if (issue.claimed) addBlocked(issue.id, 'claimed');
    if (issue.state !== 'Ready' && !issue.claimed) addBlocked(issue.id, `not-ready:${issue.state}`);
    for (const blocker of issue.blockers) {
      const dependency = byId.get(blocker);
      if (!dependency) addBlocked(issue.id, `unknown-blocker:${blocker}`);
      else if (!completed(dependency)) {
        const reasons = waiting.get(issue.id) ?? new Set<string>();
        reasons.add(`blocker-not-done:${blocker}`);
        waiting.set(issue.id, reasons);
      }
    }
  }

  const dependencies = new Map(input.issues.map(issue => [issue.id, closed.has(issue.state) ? [] :
    issue.blockers.filter(id => byId.has(id) && !completed(byId.get(id)))]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycleMembers = new Set<string>();
  const walkCycles = (id: string, stack: string[]) => {
    if (visiting.has(id)) {
      const start = stack.indexOf(id);
      for (const member of stack.slice(start)) cycleMembers.add(member);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of dependencies.get(id) ?? []) walkCycles(dependency, [...stack, id]);
    visiting.delete(id);
    visited.add(id);
  };
  for (const issue of input.issues) walkCycles(issue.id, []);
  for (const id of cycleMembers) addBlocked(id, 'dependency-cycle');

  const dependents = new Map<string, string[]>();
  for (const issue of input.issues) for (const blocker of dependencies.get(issue.id) ?? []) {
    const list = dependents.get(blocker) ?? [];
    list.push(issue.id);
    dependents.set(blocker, list);
  }
  const chain = new Map<string, number>();
  const chainLength = (id: string): number => {
    if (chain.has(id)) return chain.get(id)!;
    if (cycleMembers.has(id)) return 0;
    let length = 0;
    for (const dependent of dependents.get(id) ?? []) {
      const issue = byId.get(dependent)!;
      if (issue.inScope !== false && !closed.has(issue.state) && !cycleMembers.has(dependent)) {
        length = Math.max(length, 1 + chainLength(dependent));
      }
    }
    chain.set(id, length);
    return length;
  };
  for (const issue of input.issues) chainLength(issue.id);

  const candidates = input.issues.filter(issue => issue.inScope !== false && issue.state === 'Ready' && !blocked.has(issue.id));
  const active = input.issues.filter(issue => !closed.has(issue.state) && (issue.claimed || issue.state === 'In Progress' || issue.state === 'Active'));
  for (const issue of candidates) for (const worker of active) if (pathOverlap(issue, worker)) addBlocked(issue.id, `conflict:${worker.id}`);
  const remaining = candidates.filter(issue => !blocked.has(issue.id));
  const batches: string[][] = [];
  const slots = Math.max(0, input.capacity - active.length);
  const scheduled = new Set<string>();
  while (remaining.length && slots > 0) {
    const batch: Issue[] = [];
    const ranked = orderIssues(remaining.filter(issue => issue.blockers.every(id => completed(byId.get(id)) || scheduled.has(id))), chain);
    for (const issue of ranked) {
      if (batch.some(other => pathOverlap(issue, other))) continue;
      batch.push(issue);
      remaining.splice(remaining.indexOf(issue), 1);
      if (batch.length === slots) break;
    }
    if (!batch.length) break;
    batches.push(batch.map(issue => issue.id));
    batch.forEach(issue => scheduled.add(issue.id));
  }
  if (!slots && candidates.length) for (const issue of candidates) addBlocked(issue.id, 'capacity-held');
  return {
    next: batches[0]?.[0] ?? null,
    batches,
    forecast: batches.slice(1),
    eligible: batches[0] ?? [],
    blocked: Object.fromEntries([...new Map([...blocked, ...waiting].map(([id, reasons]) => [id, new Set([...(blocked.get(id) ?? []), ...reasons])])).entries()]
      .sort(([a], [b]) => a.localeCompare(b)).map(([id, reasons]) => [id, [...reasons].sort()])),
  };
}

if (process.argv[1]?.endsWith('plan-batch.ts')) {
  try {
    const input = readFileSync(0, 'utf8').trim();
    if (!input) throw new Error('Expected JSON on stdin');
    process.stdout.write(`${JSON.stringify(planBatch(JSON.parse(input)))}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
