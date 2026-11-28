/** Offline comparison on generated unit-duration projects. Run with Node.js 24+. */
import assert from 'node:assert/strict';
import { planBatch, type Issue } from '../plugin/skills/delivery/scripts/plan-batch.ts';

const projects = 48;
const capacity = Number(process.argv[2] ?? 2);
let state = Number(process.argv[3] ?? 728091);
assert(Number.isInteger(capacity) && capacity >= 1 && capacity <= 7);
assert(Number.isSafeInteger(state) && state >= 0);
const seed = state;
function draw(limit: number) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor(state / 2 ** 32 * limit);
}

function project(index: number): Issue[] {
  return Array.from({ length: 7 }, (_, i) => ({
    id: 'I' + i, state: 'Ready', claimed: false, priority: index % 2 ? 1 + draw(4) : 3,
    blockers: Array.from({ length: i }, (_, j) => j).filter(() => draw(6) === 0).map(j => 'I' + j),
    paths: ['unit-' + draw(4)],
  }));
}

// Independent oracle enumerates every safe group up to capacity on the remaining graph.
function choices(issues: Issue[], done: number) {
  const ready = issues.map((_, i) => i).filter(i => !(done & (1 << i)) &&
    issues[i].blockers.every(id => done & (1 << Number(id.slice(1)))));
  const result: number[][] = [[]];
  for (const i of ready) {
    const additions = result.filter(group => group.length < capacity &&
      group.every(j => issues[i].paths[0] !== issues[j].paths[0])).map(group => [...group, i]);
    result.push(...additions);
  }
  return result.slice(1);
}

function advance(done: number, wave: number[]) {
  return wave.reduce((mask, i) => mask | (1 << i), done);
}

function compare(issues: Issue[]) {
  const terminal = (1 << issues.length) - 1;
  function optimalWaves(respectPriority: boolean) {
    const memo = new Map([[terminal, 0]]);
    function oracle(done: number): number {
      const cached = memo.get(done);
      if (cached !== undefined) return cached;
      const legal = choices(issues, done);
      const priority = Math.min(...legal.flat().map(i => issues[i].priority));
      const allowed = respectPriority ? legal.filter(group => group.some(i => issues[i].priority === priority)) : legal;
      const minimum = 1 + Math.min(...allowed.map(w => oracle(advance(done, w))));
      memo.set(done, minimum);
      return minimum;
    }
    return oracle(0);
  }
  let done = 0;
  let waves = 0;
  while (done !== terminal) {
    const snapshot = issues.map((issue, i) => ({ ...issue, state: done & (1 << i) ? 'Done' : 'Ready' }));
    const plan = planBatch({ issues: snapshot, capacity });
    const wave = (plan.batches[0] ?? []).map(id => Number(id.slice(1))).sort((a, b) => a - b);
    assert(choices(issues, done).some(candidate => String(candidate) === String(wave)), 'unsafe wave or deadlock');
    done = advance(done, wave);
    waves++;
  }
  let simpleDone = 0;
  let simpleWaves = 0;
  while (simpleDone !== terminal) {
    const legal = choices(issues, simpleDone);
    const ranked = legal.filter(group => group.length === 1).flat()
      .sort((a, b) => issues[a].priority - issues[b].priority || a - b);
    const firstFit: number[] = [];
    for (const i of ranked) {
      if (firstFit.length < capacity && firstFit.every(j => issues[j].paths[0] !== issues[i].paths[0])) firstFit.push(i);
    }
    simpleDone = advance(simpleDone, firstFit);
    simpleWaves++;
  }
  return { waves, simpleWaves, best: optimalWaves(false), priorityBound: optimalWaves(true) };
}

let scheduled = 0;
let lowerBound = 0;
let priorityOnly = 0;
let optimalProjects = 0;
let worstGap = 0;
let priorityBoundWaves = 0;
for (let i = 0; i < projects; i++) {
  const { waves, simpleWaves, best, priorityBound } = compare(project(i));
  assert(waves >= priorityBound && priorityBound >= best);
  priorityBoundWaves += priorityBound;
  priorityOnly += simpleWaves;
  scheduled += waves;
  lowerBound += best;
  optimalProjects += Number(waves === best);
  worstGap = Math.max(worstGap, waves - best);
}
console.log(JSON.stringify({ seed, projects, issues: projects * 7, capacity, sequentialWaves: projects * 7,
  priorityOnlyWaves: priorityOnly, scheduledWaves: scheduled, minimumWavesIgnoringPriority: lowerBound, priorityBoundWaves, optimalProjects, worstGap }));
