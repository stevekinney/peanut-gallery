import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLinearTransport } from '../plugin/skills/planning/scripts/linear-plan-transport.ts';

test('Linear transport uses filtered reads, paginated searches, flattened rows and caller IDs', async () => {
  const requests: Array<{ query: string; variables: Record<string, unknown> }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (_input, init) => {
    const request = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> };
    requests.push(request);
    const query = request.query;
    if (query.includes('VerifyWorkspace')) return Response.json({ data: { viewer: { organization: { id: 'workspace' } } } });
    if (query.includes('VerifyTeam')) return Response.json({ data: { team: { id: 'team', states: { nodes: [{ id: 'backlog', name: 'Backlog' }, { id: 'ready', name: 'Ready' }] } } } });
    if (query.includes('ReadProject')) return Response.json({ data: { projects: { nodes: [{ id: request.variables.id, updatedAt: '1', name: 'Project', description: 'Text', content: '## Scope', teams: { nodes: [{ id: 'team' }] } }] } } });
    if (query.includes('ReadRelation')) return Response.json({ data: { issueRelation: { id: request.variables.id, updatedAt: '1', type: 'blocks', issue: { id: 'a' }, relatedIssue: { id: 'b' } } } });
    if (query.includes('SearchProjects')) {
      assert.equal(request.variables.teamId, 'team');
      assert.match(query, /team\(id: \$teamId\) \{ projects\(includeSubTeams: false/);
      return Response.json({ data: {team: { projects: { nodes: request.variables.after ? [{ id: 'p2', name: 'Project' }] : [{ id: 'p1', name: 'Project' }], pageInfo: request.variables.after ? { hasNextPage: false, endCursor: null } : { hasNextPage: true, endCursor: 'next' } } } } });
    }
    if (query.includes('CreateProject')) return Response.json({ data: { projectCreate: { success: true, project: { id: (request.variables.input as Record<string, unknown>).id } } } });
    if (query.includes('UpdateProject')) return Response.json({ data: { projectUpdate: { success: true, project: { id: request.variables.id } } } });
    throw new Error(`unexpected query ${query}`);
  }) as typeof fetch;
  try {
    const tracker = createLinearTransport('test-key', 'https://linear.test/graphql');
    await tracker.verify('workspace', 'team', 'backlog', 'ready');
    assert.deepEqual(await tracker.read('project', 'project-id'), { id: 'project-id', updatedAt: '1', teamIds: ['team'], name: 'Project', description: 'Text', content: '## Scope' });
    assert.deepEqual(await tracker.read('relation', 'relation-id'), { id: 'relation-id', updatedAt: '1', type: 'blocks', issueId: 'a', relatedIssueId: 'b' });
    assert.deepEqual(await tracker.search('project', { teamId: 'team' }, 'Project'), ['p1', 'p2']);
    await tracker.write('project', 'project-id', { name: 'Project' }, false);
    await tracker.write('project', 'project-id', { description: 'Changed', content: '## Scope' }, true);
    assert.equal((requests.find(request => request.query.includes('UpdateProject'))?.variables.input as Record<string, unknown>).content, '## Scope');
    assert.equal((requests.find(request => request.query.includes('CreateProject'))?.variables.input as Record<string, unknown>).id, 'project-id');
    assert.equal((requests.find(request => request.query.includes('UpdateProject'))?.variables.input as Record<string, unknown>).id, undefined);
  } finally { globalThis.fetch = originalFetch; }
});
