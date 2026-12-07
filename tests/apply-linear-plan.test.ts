import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyPlan, type PlanPacket } from '../plugin/skills/planning/scripts/apply-linear-plan.ts';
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
  /** Store Markdown the way Linear does instead of byte for byte. */
  linearMarkdown = false;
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
    if (this.linearMarkdown && kind === 'project' && typeof input.description === 'string' && input.description.length > 255)
      throw new Error('Linear GraphQL error: Argument Validation Error');
    const key = `${kind}:${id}`; const existing = this.rows.get(key); const row: Row = { kind, id, ...existing, ...input, updatedAt: String(++this.sequence) };
    if (this.linearMarkdown) for (const field of kind === 'project' ? ['content'] : kind === 'issue' ? ['description'] : []) if (typeof input[field] === 'string') row[field] = linearRewrite(input[field] as string);
    if (kind === 'issue' && !row.identifier) row.identifier = `TEAM-${this.sequence}`;
    this.rows.set(key, row); this.writes.push({ kind, id, input: { ...input }, update });
    if (this.writes.length === this.failAfter) throw new Error(`response lost after ${kind} write`);
  }
}

// Mirrors what Linear did to issue descriptions and project content on save on 2026-11-29: `*` bullets,
// blank lines after headings and around lists, and auto-linked bare domains. The `\\_` escape is a
// tolerated form, not an observed rewrite. Linear returned the short project description unchanged.
function linearRewrite(text: string) {
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    const bullet = /^(\s*)- /.test(line);
    const previous = lines.at(-1);
    if (previous !== undefined && previous !== '' && (previous.startsWith('#') || (bullet && !/^\s*\* /.test(previous)))) lines.push('');
    lines.push(line.replace(/^(\s*)- /, '$1* ').replace(/(?<![\w`.\/-])((?:[a-z0-9-]+\.)+(?:com|org|net))(?![\w`])/g, '[$1](<http://$1>)').replace(/_/g, '\\_'));
  }
  return lines.join('\n') + '\n';
}

function linearShaped(s: ReturnType<typeof setup>) {
  const body = ['## Brief', 'Prepare example.com before TEAM-P2.', '## Acceptance criteria', '- AC-1: The snake_case flag is set.', '- AC-2: `node --test` exits zero.'].join('\n');
  return { ...s.packet, issues: s.packet.issues.map(issue => issue.key === 'TEAM-P1' ? { ...issue, description: body } : issue) };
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

test('accepts Linear-normalized Markdown read-backs and resumes without rewriting them', async () => {
  const s = setup(); const tracker = new FakeTracker(); tracker.linearMarkdown = true; const packet = linearShaped(s);
  try { const result = await applyPlan(packet, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker });
    assert.equal(result.phase, 'complete');
    const stored = tracker.rows.get(`issue:${ids.prepare}`)?.description as string;
    assert.match(stored, /^\* AC-1: The snake\\_case flag/m); assert.match(stored, /\[example\.com\]\(<http:\/\/example\.com>\)/); assert.match(stored, new RegExp(`before ${result.map['TEAM-P2']}\\.`));
    const writes = tracker.writes.length;
    await applyPlan(packet, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker });
    assert.equal(tracker.writes.length, writes, 'a normalized match is adopted, not rewritten');
  } finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('still rejects a read-back whose Markdown differs in substance', async () => {
  const s = setup(); const tracker = new FakeTracker(); tracker.linearMarkdown = true;
  tracker.wrongRead = (kind, _id, row) => kind === 'issue' && typeof row.description === 'string' ? { ...row, description: row.description.replace('AC-1', 'AC-9') } : row;
  try { await assert.rejects(applyPlan(linearShaped(s), { statePath: s.statePath, packetDirectory: s.directory, transport: tracker }), /Tracker readback differs for Prepare/); }
  finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('rejects a project description over 255 characters before any tracker call and points to content', async () => {
  const s = setup(); const tracker = new FakeTracker(); tracker.linearMarkdown = true;
  const long = { ...s.packet, project: { ...s.packet.project, description: 'x'.repeat(256) } };
  try { await assert.rejects(applyPlan(long, { statePath: s.statePath, packetDirectory: s.directory, dryRun: true, transport: tracker }), /Project description is 256 characters; Linear accepts at most 255\. Put longer project text in content/);
    await assert.rejects(applyPlan(long, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker }), /at most 255/);
    assert.equal(tracker.writes.length, 0);
  } finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('writes long project text to content, rewrites its references, and verifies it after normalization', async () => {
  const s = setup(); const tracker = new FakeTracker(); tracker.linearMarkdown = true;
  const content = ['## Scope', ...Array.from({ length: 12 }, (_, n) => `- Outcome ${n} for example.com, delivered by TEAM-P1.`)].join('\n');
  const packet = { ...s.packet, project: { ...s.packet.project, description: 'Short summary.', content } };
  try { const result = await applyPlan(packet, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker });
    const project = tracker.rows.get(`project:${ids.project}`)!;
    assert.ok(content.length > 255); assert.equal(project.description, 'Short summary.');
    assert.match(project.content, new RegExp(`^\\* Outcome 0 for \\[example\\.com\\]\\(<http://example\\.com>\\), delivered by ${result.map['TEAM-P1']}\\.$`, 'm'));
    assert.doesNotMatch(project.content, /TEAM-P1/);
    const projectWrites = tracker.writes.filter(write => write.kind === 'project');
    assert.equal(projectWrites.length, 2); assert.ok(Object.hasOwn(projectWrites[0].input, 'content')); assert.deepEqual(Object.keys(projectWrites[1].input), ['content']);
  } finally { rmSync(s.directory, { recursive: true, force: true }); }
});

test('response loss with Linear-normalized storage still produces exactly the uninterrupted writes', async t => {
  const fixture = setup(); const packet = linearShaped(fixture);
  t.after(() => rmSync(fixture.directory, { recursive: true, force: true }));
  const control = new FakeTracker(); control.linearMarkdown = true;
  const reference = await applyPlan(packet, { ...fixture, transport: control });
  for (let index = 1; index <= control.writes.length; index++) {
    const tracker = new FakeTracker(); tracker.linearMarkdown = true; tracker.failAfter = index;
    const options = { statePath: join(fixture.directory, 'linear-' + index + '.json'), transport: tracker };
    await assert.rejects(applyPlan(packet, options), /response lost/);
    tracker.failAfter = 0;
    const result = await applyPlan(packet, options);
    assert.deepEqual(result.map, reference.map);
    assert.deepEqual(tracker.writes, control.writes, 'interruption after write ' + index);
  }
});

test('rejects a read-back that drops an escape the draft has', async () => {
  const s = setup(); const tracker = new FakeTracker();
  const packet = { ...s.packet, issues: s.packet.issues.map(issue => issue.key === 'TEAM-P1' ? { ...issue, description: 'Run `echo` with \\* literally before TEAM-P2.' } : issue) };
  tracker.wrongRead = (kind, _id, row) => kind === 'issue' && typeof row.description === 'string' ? { ...row, description: row.description.replace('\\*', '*') } : row;
  try { await assert.rejects(applyPlan(packet, { statePath: s.statePath, packetDirectory: s.directory, transport: tracker }), /Tracker readback differs for Prepare/); }
  finally { rmSync(s.directory, { recursive: true, force: true }); }
});

