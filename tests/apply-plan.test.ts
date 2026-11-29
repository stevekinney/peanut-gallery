import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyPlan, type PlanPacket } from '../plugin/skills/planning/scripts/apply-plan.ts';
import type { Kind, Row, Tracker } from '../plugin/skills/planning/scripts/linear-plan-transport.ts';

const ids = {
  workspace: '00000000-0000-4000-8000-000000000001', team: '00000000-0000-4000-8000-000000000002',
  backlog: '00000000-0000-4000-8000-000000000003', ready: '00000000-0000-4000-8000-000000000004',
  project: '00000000-0000-4000-8000-000000000010', milestone: '00000000-0000-4000-8000-000000000011',
  prepare: '00000000-0000-4000-8000-000000000012', ship: '00000000-0000-4000-8000-000000000013', relation: '00000000-0000-4000-8000-000000000014',
};

function packet(receiptPath: string): PlanPacket {
  return { version: 1, revision: 'revision-1', workspaceId: ids.workspace, teamId: ids.team, states: { backlogId: ids.backlog, readyId: ids.ready },
    project: { key: 'project', id: ids.project, name: 'Example', description: 'Project for TEAM-P2.' },
    milestones: [{ key: 'milestone', id: ids.milestone, name: 'First milestone', description: 'Includes TEAM-P1 and TEAM-P2.', project: 'project' }],
    issues: [
      { key: 'TEAM-P1', id: ids.prepare, title: 'Prepare', description: 'Prepare before TEAM-P2.', project: 'project', milestone: 'milestone', stateId: ids.backlog, labelIds: [], priority: 2 },
      { key: 'TEAM-P2', id: ids.ship, title: 'Ship', description: 'Ship the result from TEAM-P1.', project: 'project', milestone: 'milestone', stateId: ids.ready, labelIds: [], priority: 1, ownerApprovedReady: true,
        readyGateReceipt: { path: receiptPath, revision: 'revision-1', exit: 0 } },
    ], relations: [{ id: ids.relation, type: 'blocks', issue: 'TEAM-P2', relatedIssue: 'TEAM-P1' }] };
}

class FakeTracker implements Tracker {
  readonly rows = new Map<string, Row>();
  readonly writes: { kind: Kind; id: string; input: Row; update: boolean }[] = [];
  failAfter = 0;
  wrongRead?: (kind: Kind, id: string, row: Row) => Row;
  private sequence = 0;
  async verify(workspaceId: string, teamId: string, backlogId: string, readyId: string) {
    assert.deepEqual([workspaceId, teamId, backlogId, readyId], [ids.workspace, ids.team, ids.backlog, ids.ready]);
  }
  async read(kind: Kind, id: string) {
    const row = this.rows.get(`${kind}:${id}`);
    return row ? (this.wrongRead ? this.wrongRead(kind, id, structuredClone(row)) : structuredClone(row)) : null;
  }
  async search(kind: Kind, scope: Record<string, string>, title: string) {
    return [...this.rows.values()].filter(row => {
      if (row.kind !== kind) return false;
      if (kind === 'relation') return row.type === scope.type && row.issueId === scope.issueId && row.relatedIssueId === scope.relatedIssueId;
      return kind === 'project' ? row.name === title : kind === 'milestone' ? row.name === title && row.projectId === scope.projectId : row.title === title && row.teamId === scope.teamId && row.projectId === scope.projectId;
    }).map(row => row.id as string);
  }
  async write(kind: Kind, id: string, input: Record<string, unknown>, update: boolean) {
    const key = `${kind}:${id}`; const existing = this.rows.get(key); const row: Row = { kind, id, ...existing, ...input, updatedAt: String(++this.sequence) };
    if (kind === 'issue' && !row.identifier) row.identifier = `TEAM-${this.sequence}`;
    this.rows.set(key, row); this.writes.push({ kind, id, input: { ...input }, update });
    if (this.writes.length === this.failAfter) throw new Error(`response lost after ${kind} write`);
  }
}

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'peanut-gallery-apply-')); const receipt = join(directory, 'receipt.json');
  const description = 'Ship the result from TEAM-P1.';
  writeFileSync(receipt, JSON.stringify({ revision: 'revision-1', issueId: ids.ship, descriptionSha256: createHash('sha256').update(description).digest('hex'), structuralExit: 0, reviewer: 'junior-engineer', openQuestions: 0 }));
  return { directory, statePath: join(directory, 'state.json'), packet: packet('receipt.json') };
}

test('dry-run performs no tracker calls and previews every ordered write', async () => {
  const s = setup(); const tracker = new FakeTracker();
  try { const result = await applyPlan(s.packet, { statePath: s.statePath, packetDirectory: s.directory, dryRun: true, transport: tracker }); assert.equal(result.phase, 'complete'); assert.equal(tracker.writes.length, 0); assert.equal(result.writes.length, 10); assert.ok(result.writes.some(write => write.step.startsWith('rewrite:'))); }
  finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('writes scoped rows, rewrites references, promotes Ready last, and records relation IDs', async () => {
  const s = setup(); const tracker = new FakeTracker();
  try { const result = await applyPlan(s.packet, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker });
    assert.equal(result.phase, 'complete'); assert.deepEqual(Object.keys(result.map), ['TEAM-P1', 'TEAM-P2']);
    const first = result.map['TEAM-P1']; const second = result.map['TEAM-P2'];
    assert.match(first, /^TEAM-\d+$/); assert.match(second, /^TEAM-\d+$/); assert.notEqual(first, second);
    assert.equal(tracker.rows.get(`project:${ids.project}`)?.description, `Project for ${second}.`); assert.equal(tracker.rows.get(`issue:${ids.ship}`)?.description, `Ship the result from ${first}.`);
    assert.equal(tracker.rows.get(`issue:${ids.ship}`)?.stateId, ids.ready); assert.equal(tracker.rows.get(`relation:${ids.relation}`)?.issueId, ids.ship); assert.equal(tracker.writes.at(-1)?.kind, 'issue');
    assert.deepEqual(JSON.parse(readFileSync(s.statePath, 'utf8')), result);
  } finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('rejects duplicate titles, wrong readbacks, and drafted blockers targeting Ready', async () => {
  const s = setup();
  try { const duplicate = new FakeTracker(); duplicate.rows.set('issue:other', { kind: 'issue', id: 'other', title: 'Prepare', teamId: ids.team, projectId: ids.project });
    await assert.rejects(applyPlan(s.packet, { statePath: s.statePath, packetDirectory: s.directory, transport: duplicate }), /Conflicting scoped title/);
    const wrong = new FakeTracker(); wrong.wrongRead = () => ({ kind: 'project', id: 'wrong', updatedAt: '1', teamIds: [ids.team], name: 'Other', description: '' });
    await assert.rejects(applyPlan(s.packet, { statePath: s.statePath, packetDirectory: s.directory, transport: wrong }), /Unexpected read identity|Tracker readback differs/);
    const blocked = { ...s.packet, relations: [{ id: ids.relation, type: 'blocks' as const, issue: 'TEAM-P1', relatedIssue: 'TEAM-P2' }] };
    await assert.rejects(applyPlan(blocked, { statePath: s.statePath, packetDirectory: s.directory, transport: new FakeTracker() }), /unresolved drafted blocker/);
  } finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('requires matching Ready proof and rejects stale existing edits', async () => {
  const s = setup();
  try { const noReceipt = { ...s.packet, issues: s.packet.issues.map(issue => issue.key === 'TEAM-P2' ? { ...issue, readyGateReceipt: undefined } : issue) };
    await assert.rejects(applyPlan(noReceipt, { statePath: s.statePath, packetDirectory: s.directory, transport: new FakeTracker() }), /Ready requires/);
    const tracker = new FakeTracker(); tracker.rows.set(`project:${ids.project}`, { kind: 'project', id: ids.project, updatedAt: 'old', teamIds: [ids.team], name: 'Example', description: 'changed' });
    await assert.rejects(applyPlan(s.packet, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker }), /Unapproved or stale existing item/);
  } finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('response loss after each create, rewrite, or promotion produces exactly the uninterrupted writes', async t => {
  const fixture = setup();
  t.after(() => rmSync(fixture.directory, { recursive: true, force: true }));
  const control = new FakeTracker();
  const reference = await applyPlan(fixture.packet, {...fixture,transport:control});
  for (let index = 1; index <= control.writes.length; index++) {
    const tracker = new FakeTracker();
    tracker.failAfter = index;
    const options = { statePath: join(fixture.directory,index+'.json'), transport:tracker };
    await assert.rejects(applyPlan(fixture.packet,options), /response lost/);
    tracker.failAfter = 0;
    const result = await applyPlan(fixture.packet,options);
    assert.deepEqual(result.map,reference.map);
    assert.deepEqual(tracker.writes,control.writes,'interruption after write '+index);
    assert.deepEqual(tracker.rows,control.rows);
    await applyPlan(fixture.packet,options);
    assert.deepEqual(tracker.writes,control.writes);
  }
});
