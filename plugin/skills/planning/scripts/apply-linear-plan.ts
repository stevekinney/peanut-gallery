import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { relationGraphFindings } from './readiness-rules.ts';
import { parseMarkdownDraft } from './readiness-markdown.ts';
import { linearMarkdownMatches } from './linear-markdown.ts';
import { createLinearTransport, type Kind, type Tracker, type Row } from './linear-plan-transport.ts';

type Item = { key: string; id: string; expectedUpdatedAt?: string };
type Named = Item & { name: string; description?: string };
type Issue = Item & {
  title: string; description: string; stateId: string; project?: string; milestone?: string;
  labelIds?: string[]; priority?: number; ownerApprovedReady?: boolean;
  readyGateReceipt?: { path: string; revision: string; exit: number };
};
type Relation = { id: string; type: 'blocks' | 'related' | 'duplicate'; issue: string; relatedIssue: string };
export type PlanPacket = {
  version: 1; revision: string; workspaceId: string; teamId: string;
  states: { backlogId: string; readyId: string; backlogName?: string; readyName?: string }; project: Named & { content?: string };
  milestones: (Named & { project?: string })[]; issues: Issue[]; relations: Relation[];
};
type Write = { step: string; kind: Kind; id: string; input: Row };
type Checkpoint = { before: string | null; after?: string };
type State = {
  digest: string; phase: 'applying' | 'complete'; map: Record<string, string>;
  checkpoints: Record<string, Checkpoint>; writes: Write[];
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const provisional = /(?<![\w-])[A-Z][A-Z0-9]*-P\d+(?![\w-])/g;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
/** Linear refuses a longer project description with `Argument Validation Error`. */
export const projectDescriptionLimit = 255;
/** Fields Linear stores as Markdown and rewrites on save. */
const markdownFields = new Set(['description','content']);

function checkProjectDescription(description: string | undefined) {
  if (description !== undefined && description.length > projectDescriptionLimit)
    throw Error(`Project description is ${description.length} characters; Linear accepts at most ${projectDescriptionLimit}. Put longer project text in content.`);
}

function relationsFor(key: string, relations: Relation[]) {
  const blockedBy: string[] = [], blocks: string[] = [], related: string[] = [];
  for (const edge of relations) {
    if (edge.type === 'blocks' && edge.issue === key) blocks.push(edge.relatedIssue);
    if (edge.type === 'blocks' && edge.relatedIssue === key) blockedBy.push(edge.issue);
    if (edge.type === 'related' && edge.issue === key) related.push(edge.relatedIssue);
    if (edge.type === 'related' && edge.relatedIssue === key) related.push(edge.issue);
  }
  return {blockedBy, blocks, related};
}

function validate(packet: PlanPacket, directory: string) {
  if (packet.version !== 1 || !packet.revision || !packet.workspaceId || !packet.teamId ||
      !packet.project || !Array.isArray(packet.milestones) || !Array.isArray(packet.issues) || !packet.issues.length ||
      !Array.isArray(packet.relations) || !uuid.test(packet.states?.backlogId) ||
      !uuid.test(packet.states.readyId) || packet.states.readyId === packet.states.backlogId) throw Error('Invalid plan header or state IDs');
  const items = [packet.project, ...packet.milestones, ...packet.issues];
  const ids = [...items, ...packet.relations].map(row => row.id);
  if (ids.some(id => !uuid.test(id)) || new Set(ids.map(id => id.toLowerCase())).size !== ids.length) throw Error('Every item needs a distinct drafted UUIDv4');
  if (items.some(row => !row.key || typeof row.key !== 'string') || new Set(items.map(row => row.key)).size !== items.length) throw Error('Every item needs a unique key');
  const keys = new Set(packet.issues.map(issue => issue.key));
  if (!packet.project.name?.trim() || packet.milestones.some(m => !m.name?.trim() || (m.project !== undefined && m.project !== packet.project.key))) throw Error('Invalid project or milestone');
  const titles = [...packet.milestones.map(m => 'milestone:'+m.name), ...packet.issues.map(i => 'issue:'+i.title)];
  if (new Set(titles).size !== titles.length) throw Error('Duplicate drafted title in scope');
  if (packet.project.content !== undefined && typeof packet.project.content !== 'string') throw Error('Invalid project content');
  checkProjectDescription(packet.project.description);
  for (const text of [...items.map(item => item.description), packet.project.content]) {
    if (text !== undefined && typeof text !== 'string') throw Error('Invalid body');
    for (const key of text?.match(provisional) ?? []) if (!keys.has(key)) throw Error('Unknown provisional reference '+key);
  }
  for (const issue of packet.issues) {
    if (!/^[A-Z][A-Z0-9]*-P\d+$/.test(issue.key) || !issue.title?.trim() || !issue.description?.trim() ||
        (issue.project !== undefined && issue.project !== packet.project.key) ||
        (issue.milestone !== undefined && !packet.milestones.some(m => m.key === issue.milestone)) ||
        ![packet.states.backlogId, packet.states.readyId].includes(issue.stateId) ||
        (issue.labelIds !== undefined && (!Array.isArray(issue.labelIds) || issue.labelIds.some(id => !uuid.test(id)))) ||
        (issue.priority !== undefined && (!Number.isInteger(issue.priority) || issue.priority < 0 || issue.priority > 4))) throw Error('Invalid issue '+issue.key);
    if (issue.stateId === packet.states.readyId) {
      const receipt = issue.readyGateReceipt;
      if (issue.ownerApprovedReady !== true || !receipt || receipt.exit !== 0 || receipt.revision !== packet.revision) throw Error('Ready requires owner approval and a matching gate receipt');
      const proof = JSON.parse(readFileSync(resolve(directory, receipt.path), 'utf8'));
      if (proof.revision !== packet.revision || proof.issueId !== issue.id || proof.descriptionSha256 !== hash(issue.description) ||
          proof.structuralExit !== 0 || proof.reviewer !== 'junior-engineer' || proof.openQuestions !== 0) throw Error('Ready gate receipt does not cover '+issue.key);
    }
  }
  const edges = new Set<string>();
  for (const r of packet.relations) {
    const key = [r.type,r.issue,r.relatedIssue].join(':');
    if (!keys.has(r.issue) || !keys.has(r.relatedIssue) || r.issue === r.relatedIssue || !['blocks','related','duplicate'].includes(r.type) || edges.has(key)) throw Error('Invalid or duplicate relation '+key);
    if (r.type === 'blocks' && packet.issues.some(i => i.key === r.relatedIssue && i.stateId === packet.states.readyId)) throw Error('Ready issue has an unresolved drafted blocker');
    edges.add(key);
  }
  const graph = packet.issues.map(i => ({header:{identifier:i.key,relations:relationsFor(i.key,packet.relations)}}));
  const [error] = relationGraphFindings(graph,'plan');
  if (error) throw Error(error.message);
}

function matches(row: Row, fields: Row) {
  return Object.entries(fields).every(([k,v]) => Array.isArray(v)
    ? Array.isArray(row[k]) && JSON.stringify([...row[k]].sort()) === JSON.stringify([...v].sort())
    : row[k] === v || ((row[k] === null || row[k] === undefined) && v === '') ||
      // Linear rewrites Markdown on save; accept the stored body only as the draft plus Linear's own rewrites.
      (markdownFields.has(k) && typeof v === 'string' && linearMarkdownMatches(row[k] ?? '', v)));
}

export async function applyPlan(packet: PlanPacket, options: { statePath: string; dryRun?: boolean; transport: Tracker; packetDirectory?: string }): Promise<State> {
  const {statePath, dryRun, transport} = options;
  validate(packet, options.packetDirectory ?? dirname(statePath));
  const digest = hash(JSON.stringify(packet));
  const fresh: State = { digest, phase: 'applying', checkpoints: {}, map: {}, writes: [] };
  const lock = statePath+'.lock';
  if (!dryRun) {
    mkdirSync(dirname(statePath), { recursive: true });
    try { writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw Error('Apply state is locked. Check its recorded process before removing the lock.'); throw error; }
  }
  try {
    const state: State = !dryRun && existsSync(statePath) ? JSON.parse(readFileSync(statePath,'utf8')) : fresh;
    if (state.digest !== digest) throw Error('State belongs to a different plan packet');
    const save = () => {
      if (dryRun) return;
      const temp = statePath+'.'+randomUUID()+'.tmp';
      try { writeFileSync(temp, JSON.stringify(state,null,2)+'\n',{mode:0o600}); renameSync(temp,statePath); }
      finally { rmSync(temp,{force:true}); }
    };
    if (!dryRun) await transport.verify(packet.workspaceId, packet.teamId, packet.states.backlogId, packet.states.readyId,
      { backlog: packet.states.backlogName ?? 'Backlog', ready: packet.states.readyName ?? 'Ready' });
    const expectedTimes = new Map<string,string>();
    const apply = async (kind: Kind, item: { id:string; expectedUpdatedAt?:string }, stage: string, fields: Row, scope: Record<string,string>, title: string, initial: boolean) => {
      const step = stage+':'+item.id;
      if (dryRun) { state.writes.push({step,kind,id:item.id,input:fields}); return; }
      const prior = state.checkpoints[step];
      // Earlier steps may have been superseded by a verified rewrite or promotion.
      if (prior?.after) { expectedTimes.set(item.id,prior.after); return; }
      const row = await transport.read(kind,item.id);
      if (row && row.id !== item.id) throw Error('Unexpected read identity for '+title);
      if (!row && !initial) throw Error('Missing item before '+stage+' for '+title);
      if (initial) {
        const hits = await transport.search(kind,scope,title);
        if (hits.some(id => id !== item.id) || hits.length > 1 || (hits.length && !row)) throw Error('Conflicting scoped title or relation '+title);
      }
      const expected = prior ? prior.before : expectedTimes.get(item.id) ?? item.expectedUpdatedAt;
      const same = row && matches(row,fields);
      if (!same && row && (!expected || row.updatedAt !== expected)) throw Error('Unapproved or stale existing item '+title);
      if (!row && expected) throw Error('Previously observed item disappeared: '+title);
      state.checkpoints[step] = { before: row?.updatedAt ?? null }; save();
      if (!same) {
        if (kind === 'project') checkProjectDescription(fields.description);
        // Never transfer an existing object between owners or projects.
        if (row && !matches(row,scopeForIdentity(kind,fields))) throw Error('Existing item belongs to another scope: '+title);
        const changes = Object.fromEntries(Object.entries(fields).filter(([k,v]) => !row || !matches(row,{[k]:v})));
        await transport.write(kind,item.id,changes,Boolean(row));
      }
      const checked = await transport.read(kind,item.id);
      if (!checked || checked.id !== item.id || !matches(checked,fields) || !checked.updatedAt) throw Error('Tracker readback differs for '+title);
      if (kind === 'issue') {
        if (typeof checked.identifier !== 'string' || !/^[A-Z][A-Z0-9]*-\d+$/.test(checked.identifier)) throw Error('Missing real issue identifier for '+title);
        const key = packet.issues.find(i => i.id === item.id)!.key;
        state.map[key] = checked.identifier;
      }
      state.checkpoints[step].after = checked.updatedAt;
      expectedTimes.set(item.id,checked.updatedAt); save();
    };
    const p = packet.project;
    const projectFields = {teamIds:[packet.teamId],name:p.name,description:p.description ?? '',...(p.content !== undefined ? {content:p.content} : {})};
    await apply('project',p,'project',projectFields,{teamId:packet.teamId},p.name,true);
    const milestoneFields = (m: Named) => ({projectId:p.id,name:m.name,description:m.description ?? ''});
    for (const m of packet.milestones) await apply('milestone',m,'milestone',milestoneFields(m),{projectId:p.id},m.name,true);
    const issueFields = (i: Issue) => ({
      teamId:packet.teamId,projectId:p.id,title:i.title,description:i.description,stateId:packet.states.backlogId,
      ...(i.milestone ? {projectMilestoneId:packet.milestones.find(m => m.key === i.milestone)!.id} : {}),
      ...(i.labelIds ? {labelIds:i.labelIds} : {}), ...(i.priority !== undefined ? {priority:i.priority} : {}),
    });
    for (const i of packet.issues) await apply('issue',i,'issue',issueFields(i),{teamId:packet.teamId,projectId:p.id},i.title,true);
    for (const r of packet.relations) {
      const fields = {type:r.type,issueId:packet.issues.find(i => i.key === r.issue)!.id,relatedIssueId:packet.issues.find(i => i.key === r.relatedIssue)!.id};
      await apply('relation',r,'relation',fields,fields,r.type,true);
    }
    const rewrite = (body:string) => body.replace(provisional,k => {
      if (dryRun) return '<identifier for '+k+'>';
      if (!state.map[k]) throw Error('Missing real identifier for '+k);
      return state.map[k];
    });
    const finish = async (kind: Kind, item: Item, fields: Row, title: string) => {
      const bodies = Object.fromEntries([...markdownFields].filter(k => typeof fields[k] === 'string').map(k => [k,rewrite(fields[k])]));
      if (Object.entries(bodies).some(([k,body]) => body !== fields[k])) await apply(kind,item,'rewrite',{...fields,...bodies},{},title,false);
    };
    await finish('project',p,projectFields,p.name);
    for (const m of packet.milestones) await finish('milestone',m,milestoneFields(m),m.name);
    for (const i of packet.issues) await finish('issue',i,issueFields(i),i.title);
    for (const i of packet.issues.filter(i => i.stateId === packet.states.readyId)) {
      await apply('issue',i,'ready',{...issueFields(i),description:rewrite(i.description),stateId:i.stateId},{},i.title,false);
    }
    if (!dryRun) {
      // A completed checkpoint never excuses external drift on a later invocation.
      for (const item of [p,...packet.milestones,...packet.issues,...packet.relations]) {
        const kind: Kind = item === p ? 'project' : 'type' in item ? 'relation' : 'title' in item ? 'issue' : 'milestone';
        const row = await transport.read(kind,item.id);
        if (!row || row.updatedAt !== expectedTimes.get(item.id)) throw Error('Tracker changed since readback: '+item.id);
      }
    }
    state.phase = 'complete'; save(); return state;
  } finally { if (!dryRun) rmSync(lock,{force:true}); }
}

function scopeForIdentity(kind:Kind, fields: Row): Row {
  const keys = kind === 'project' ? ['teamIds'] : kind === 'milestone' ? ['projectId'] : kind === 'issue' ? ['teamId','projectId'] : ['type','issueId','relatedIssueId'];
  return Object.fromEntries(keys.map(k => [k,fields[k]]));
}

const offline = async (): Promise<never> => { throw Error('Dry run attempted a tracker call'); };
const offlineTracker: Tracker = {verify:offline,read:offline,write:offline,search:offline};

// `import.meta.main` needs Node.js 24.2, so compare the entry path directly.
if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { 'dry-run': { type: 'boolean', default: false } },
    });
    const [packetPath, explicitStatePath] = positionals;
    if (!packetPath || positionals.length > 2) throw new Error('Usage: node apply-linear-plan.ts <packet.json> [state.json] [--dry-run]');
    const statePath = explicitStatePath ?? join(dirname(packetPath), 'apply-state.json');
    const packet = JSON.parse(readFileSync(packetPath, 'utf8'));
    for (const issue of packet.issues) {
      if (!issue.draft || ['description','key','title','id'].some(field => Object.hasOwn(issue,field))) throw Error('Specify a Markdown draft for each issue; its identity and body come from the file');
      const source = readFileSync(resolve(dirname(packetPath),issue.draft),'utf8').replace(/\r\n/g,'\n');
      const parsed = parseMarkdownDraft(source);
      if (parsed.headerError) throw Error(parsed.headerError);
      const key = String(parsed.header.identifier);
      const expected = relationsFor(key,packet.relations);
      const declared = parsed.header.relations as Row | undefined;
      if (!declared || !matches(declared,expected)) throw Error('Plan relations differ from the Markdown draft '+key);
      const labels = parsed.header.labels;
      if (!Array.isArray(labels)) throw Error('Draft labels are missing for '+key);
      if (issue.labelIds !== undefined) throw Error('Resolve labels from the draft using labelIdsByName');
      issue.labelIds = labels.map(name => packet.labelIdsByName?.[name]);
      if (issue.labelIds.some((id:unknown) => typeof id !== 'string' || !uuid.test(id))) throw Error('Resolve every draft label in labelIdsByName');
      Object.assign(issue, {id:parsed.header.id,key:parsed.header.identifier,title:parsed.header.title,description:parsed.body});
    }
    const dryRun = values['dry-run'];
    const transport = dryRun ? offlineTracker : createLinearTransport();
    const state = await applyPlan(packet, { statePath, dryRun, transport, packetDirectory: dirname(packetPath) });
    console.log(JSON.stringify(state, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Plan apply failed');
    process.exitCode = 1;
  }
}
