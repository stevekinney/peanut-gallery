export type Kind = 'project' | 'milestone' | 'issue' | 'relation';
export type Row = Record<string, any>;

export interface Tracker {
  verify(workspaceId: string, teamId: string, backlogId: string, readyId: string, names?: { backlog: string; ready: string }): Promise<void>;
  read(kind: Kind, id: string): Promise<Row | null>;
  search(kind: Kind, scope: Record<string, string>, title: string): Promise<string[]>;
  write(kind: Kind, id: string, input: Record<string, unknown>, update: boolean): Promise<void>;
}

const endpoint = 'https://api.linear.app/graphql';
const createInputFields: Record<Exclude<Kind, 'relation'>, readonly string[]> = {
  project: ['id', 'name', 'description', 'content', 'teamIds', 'statusId', 'priority', 'labelIds'],
  milestone: ['id', 'name', 'description', 'projectId', 'targetDate', 'sortOrder'],
  issue: ['id', 'title', 'description', 'teamId', 'stateId', 'projectId', 'projectMilestoneId', 'labelIds', 'priority'],
};
const updateInputFields: Record<Exclude<Kind, 'relation'>, readonly string[]> = {
  project: ['name', 'description', 'content', 'teamIds', 'statusId', 'priority', 'labelIds'],
  milestone: ['name', 'description', 'projectId', 'targetDate', 'sortOrder'],
  issue: ['title', 'description', 'teamId', 'stateId', 'projectId', 'projectMilestoneId', 'labelIds', 'priority'],
};

const readQueries: Record<Kind, string> = {
  project: `query ReadProject($id: ID!) { projects(filter: { id: { eq: $id } }, first: 2) { nodes { id updatedAt name description content teams { nodes { id } } } } }`,
  milestone: `query ReadMilestone($id: ID!) { projectMilestones(filter: { id: { eq: $id } }, first: 2) { nodes { id updatedAt name description project { id } } } }`,
  issue: `query ReadIssue($id: ID!) { issues(filter: { id: { eq: $id } }, first: 2) { nodes { id updatedAt identifier team { id } state { id } project { id } projectMilestone { id } title description labelIds priority } } }`,
  relation: `query ReadRelation($id: String!) { issueRelation(id: $id) { id updatedAt type issue { id } relatedIssue { id } } }`,
};

const searchQueries = {
  project: `query SearchProjects($teamId: String!, $title: String!, $after: String) { team(id: $teamId) { projects(includeSubTeams: false, filter: { name: { eq: $title } }, first: 50, after: $after) { nodes { id name } pageInfo { hasNextPage endCursor } } } }`,
  milestone: `query SearchMilestones($title: String!, $projectId: ID!, $after: String) { projectMilestones(filter: { name: { eq: $title }, project: { id: { eq: $projectId } } }, first: 50, after: $after) { nodes { id name project { id } } pageInfo { hasNextPage endCursor } } }`,
  issue: `query SearchIssues($title: String!, $teamId: ID!, $projectId: ID, $after: String) { issues(filter: { title: { eq: $title }, team: { id: { eq: $teamId } }, project: { id: { eq: $projectId } } }, first: 50, after: $after) { nodes { id title team { id } project { id } } pageInfo { hasNextPage endCursor } } }`,
  relation: `query SearchRelations($issueId: String!, $after: String) { issue(id: $issueId) { relations(first: 50, after: $after) { nodes { id type issue { id } relatedIssue { id } } pageInfo { hasNextPage endCursor } } } }`,
};

const mutations = {
  project: { create: `mutation CreateProject($input: ProjectCreateInput!) { projectCreate(input: $input) { success project { id } } }`, update: `mutation UpdateProject($id: String!, $input: ProjectUpdateInput!) { projectUpdate(id: $id, input: $input) { success project { id } } }` },
  milestone: { create: `mutation CreateMilestone($input: ProjectMilestoneCreateInput!) { projectMilestoneCreate(input: $input) { success projectMilestone { id } } }`, update: `mutation UpdateMilestone($id: String!, $input: ProjectMilestoneUpdateInput!) { projectMilestoneUpdate(id: $id, input: $input) { success projectMilestone { id } } }` },
  issue: { create: `mutation CreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id } } }`, update: `mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { id } } }` },
  relation: { create: `mutation CreateRelation($input: IssueRelationCreateInput!) { issueRelationCreate(input: $input) { success issueRelation { id } } }`, update: '' },
};

function record(value: unknown, label: string): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object`);
  return value as Row;
}

function flatten(kind: Kind, row: Row): Row {
  const base = { id: String(row.id), updatedAt: String(row.updatedAt ?? '') };
  if (kind === 'project') return { ...base, teamIds: (row.teams?.nodes ?? []).map((team: Row) => String(team.id)), name: row.name, description: row.description ?? null, content: row.content ?? null };
  if (kind === 'milestone') return { ...base, projectId: row.project?.id ? String(row.project.id) : null, name: row.name, description: row.description ?? null };
  if (kind === 'issue') return { ...base, teamId: row.team?.id ? String(row.team.id) : null, stateId: row.state?.id ? String(row.state.id) : null, projectId: row.project?.id ? String(row.project.id) : null, projectMilestoneId: row.projectMilestone?.id ? String(row.projectMilestone.id) : null, title: row.title, description: row.description ?? null, labelIds: row.labelIds ?? [], priority: row.priority ?? 0, identifier: row.identifier };
  return { ...base, type: row.type, issueId: String(row.issue?.id), relatedIssueId: String(row.relatedIssue?.id) };
}

export function createLinearTransport(apiKey = process.env.LINEAR_API_KEY, url = endpoint): Tracker {
  if (!apiKey?.trim()) throw new Error('Set LINEAR_API_KEY in the environment of this command to write to Linear.');
  const token = apiKey;
  async function execute(query: string, variables: Record<string, unknown>): Promise<Row> {
    const response = await fetch(url, { method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) });
    if (!response.ok) throw new Error(`Linear HTTP ${response.status}`);
    const payload = record(await response.json(), 'GraphQL response');
    if (Array.isArray(payload.errors) && payload.errors.length) throw new Error(`Linear GraphQL error: ${String(payload.errors[0].message ?? 'unknown')}`);
    return record(payload.data, 'GraphQL data');
  }
  async function connection(kind: Kind, query: string, variables: Record<string, unknown>): Promise<Row[]> {
    const rows: Row[] = [];
    let after: string | null = null;
    const cursors = new Set<string>();
    do {
      const data = await execute(query, { ...variables, after });
      const name = kind === 'project' ? 'projects' : kind === 'milestone' ? 'projectMilestones' : kind === 'issue' ? 'issues' : 'issueRelations';
      const page = record(kind === 'relation' ? record(data.issue, 'issue').relations : kind === 'project' ? record(data.team, 'team').projects : data[name], name);
      if (!Array.isArray(page.nodes)) throw new Error(`${name} returned no nodes`);
      rows.push(...page.nodes.map((node: unknown) => record(node, `${name} node`)));
      const info = record(page.pageInfo, `${name}.pageInfo`);
      after = info.hasNextPage === true ? info.endCursor : null;
      if (info.hasNextPage && (typeof after !== 'string' || !after || cursors.has(after))) throw new Error(`${name} returned an invalid pagination cursor`);
      if (after) cursors.add(after);
    } while (after);
    return rows;
  }
  return {
    verify: async (workspaceId, teamId, backlogId, readyId, names = { backlog: 'Backlog', ready: 'Ready' }) => {
      const organization = record(record(record(await execute(`query VerifyWorkspace { viewer { organization { id } } }`, {}), 'viewer').viewer, 'viewer').organization, 'organization');
      if (String(organization.id) !== workspaceId) throw new Error('authenticated organization does not match workspaceId');
      const data = await execute(`query VerifyTeam($id: String!) { team(id: $id) { id states { nodes { id name type position } } } }`, { id: teamId });
      const team = record(data.team, 'team');
      const states = record(team.states, 'team.states').nodes;
      if (!Array.isArray(states)) throw new Error('team states returned no nodes');
      const selected = [backlogId, readyId].map(id => states.find((state: Row) => String(state.id) === id));
      if (selected.some(state => !state) || String(selected[0].name).toLowerCase() !== names.backlog.toLowerCase() || String(selected[1].name).toLowerCase() !== names.ready.toLowerCase()) throw new Error(`state IDs are not this team’s ${names.backlog} and ${names.ready} states`);
    },
    read: async (kind, id) => {
      if (kind === 'relation') {
        const response = await fetch(url, { method: 'POST', headers: { Authorization: token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: readQueries.relation, variables: { id } }) });
        if (!response.ok) throw new Error(`Linear HTTP ${response.status}`);
        const payload = record(await response.json(), 'GraphQL response');
        if (Array.isArray(payload.errors) && payload.errors.length) {
          const message = String(payload.errors[0].message ?? '').toLowerCase();
          if (message.includes('not found')) return null;
          throw new Error(`Linear GraphQL error: ${String(payload.errors[0].message ?? 'unknown')}`);
        }
        const row = record(payload.data, 'GraphQL data').issueRelation;
        return row ? flatten(kind, record(row, 'relation')) : null;
      }
      const data = await execute(readQueries[kind], { id });
      const name = kind === 'project' ? 'projects' : kind === 'milestone' ? 'projectMilestones' : 'issues';
      const rows = record(data[name], name).nodes;
      if (!Array.isArray(rows)) throw new Error(`${name} returned no nodes`);
      if (rows.length > 1) throw new Error(`${kind} ID filter returned multiple rows`);
      return rows[0] ? flatten(kind, record(rows[0], `${kind} row`)) : null;
    },
    search: async (kind, scope, title) => {
      if (kind === 'relation') {
        const rows = await connection(kind, searchQueries.relation, {issueId: scope.issueId});
        return rows.filter(row => String(row.type) === scope.type && (scope.issueId && scope.relatedIssueId ? (String(row.issue?.id) === scope.issueId && String(row.relatedIssue?.id) === scope.relatedIssueId) : String(row.issue?.id) === scope.issueId || String(row.relatedIssue?.id) === scope.relatedIssueId)).map(row => String(row.id));
      }
      const variables: Record<string, unknown> = { title };
      if (kind === 'project') variables.teamId = scope.teamId;
      if (kind === 'milestone') variables.projectId = scope.projectId;
      if (kind === 'issue') { variables.teamId = scope.teamId; variables.projectId = scope.projectId ?? null; }
      const rows = await connection(kind, searchQueries[kind], variables);
      return rows.filter(row => kind === 'project' ? row.name === title : kind === 'milestone' ? row.name === title && String(row.project?.id) === scope.projectId : row.title === title && String(row.team?.id) === scope.teamId && (!scope.projectId || String(row.project?.id) === scope.projectId)).map(row => String(row.id));
    },
    write: async (kind, id, input, update) => {
      if (kind === 'relation' && update) throw new Error('relations are immutable; create or read them');
      const fields = kind === 'relation' ? ['id', 'type', 'issueId', 'relatedIssueId'] : update ? updateInputFields[kind] : createInputFields[kind];
      for (const key of Object.keys(input)) if (!fields.includes(key)) throw new Error(`${kind} ${update ? 'update' : 'create'} input contains unsupported field ${key}`);
      if (!update && Object.hasOwn(input, 'id') && input.id !== id) throw new Error(`${kind} create input id disagrees with its caller-supplied id`);
      if (update && Object.hasOwn(input, 'id')) throw new Error(`${kind} update input must not contain id`);
      const payload = kind === 'relation' ? { ...input, id } : update ? input : { ...input, id };
      const data = await execute(update ? mutations[kind].update : mutations[kind].create, update ? { id, input: payload } : { input: payload });
      const name = update ? (kind === 'project' ? 'projectUpdate' : kind === 'milestone' ? 'projectMilestoneUpdate' : kind === 'issue' ? 'issueUpdate' : 'issueRelationCreate') : (kind === 'project' ? 'projectCreate' : kind === 'milestone' ? 'projectMilestoneCreate' : kind === 'issue' ? 'issueCreate' : 'issueRelationCreate');
      const result = record(data[name], name);
      if (result.success !== true) throw new Error(`${name} was refused`);
      const returned = result[kind === 'project' ? 'project' : kind === 'milestone' ? 'projectMilestone' : kind === 'issue' ? 'issue' : 'issueRelation'];
      if (returned && String(record(returned, `${name} result`).id) !== id) throw new Error(`${name} returned a different object ID`);
    },
  };
}
