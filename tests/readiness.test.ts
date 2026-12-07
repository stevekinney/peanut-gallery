import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const plugin = process.env.PEANUT_GALLERY_PLUGIN_ROOT ?? fileURLToPath(new URL('../plugin/', import.meta.url));
const scripts = join(plugin, 'skills/planning/scripts');
const { checkDraftTexts, checkDraftsFolder }: typeof import('../plugin/skills/planning/scripts/readiness.ts') =
  await import(pathToFileURL(join(scripts, 'readiness.ts')).href);
const repository = {
  commitExists: (sha: string) => sha === 'abcdef1',
  pathExistsOnBase: (path: string) => path === 'src/example.ts',
};
const uuid = '6f1c2a52-1d5e-4c1e-9d8a-0a1b2c3d4e5f';
const valid = `---
id: ${uuid}
identifier: DEMO-1
title: Verify an example
team: DEMO
labels: [Type/feature, Risk/routine]
relations:
  blockedBy: []
  blocks: []
  related: []
---
## Brief
Verify the result of the example.
## Current behavior
Anchor: abcdef1
- \`src/example.ts\` exports \`example\` (verified).
## Acceptance criteria
- AC-1: The example test observes exit zero.
## Files
- \`src/example.ts\`
## Verification
### AC-1
- Observation: exit zero
- Method: run the example test
- Command: \`node --test\`
- Due: local
- Artifact: test output
## Delivery boundary
Boundary: merge
`;
const findings = (text: string) => checkDraftTexts([{ file: 'issue.md', text }], repository).findings;

test('accepts complete team contracts and rejects invalid labels, identity and missing evidence', () => {
  assert.deepEqual(findings(valid), []);
  for (const [before, after] of [
    [uuid, uuid.replace('-4c1e', '-5c1e')],
    ['blockedBy: []', 'blockedBy: DEMO-2'],
    ['blockedBy: []', 'blockedBy: [DEMO-2]\n  blockedBy: []'],
    ['exports `example` (verified)', 'is present'],
    ['- `src/example.ts` exports `example` (verified).', 'Unstructured claim.'],
    ['## Files\n- `src/example.ts`', '## Files\n- `src/example.ts` (new)'],
    ['- Due: local', '- Due: publication'],
    ['### AC-1', '### AC-2'],
  ]) {
    assert.ok(findings(valid.replace(before, after)).length, before);
  }
});

test('applies only the label groups the project configures', () => {
  const check = (text: string, labelGroups = {}) =>
    checkDraftTexts([{ file: 'issue.md', text }], repository, { labelGroups }).findings.map(finding => finding.rule);
  const unlabeled = valid.replace('Type/feature, Risk/routine', '');
  assert.deepEqual(check(unlabeled), []);
  assert.deepEqual(check(valid.replace('Type/feature, Risk/routine', 'backend, Size/large')), []);
  const groups = { Type: { required: true, values: ['feature', 'bug'] }, Risk: { required: false } };
  assert.deepEqual(check(valid, groups), []);
  assert.deepEqual(check(unlabeled, groups), ['required-labels']);
  assert.deepEqual(check(valid.replace('Type/feature', 'Type/epic'), groups), ['required-labels']);
  assert.deepEqual(check(valid.replace('Risk/routine', 'Risk/routine, Risk/trivial'), groups), ['required-labels']);
  assert.deepEqual(check(valid.replace(', Risk/routine', ''), groups), []);
});

test('detects cycles and duplicate draft UUIDs', () => {
  const secondId = 'ed1468b1-6920-406a-8ce5-5efcb0e8d43e';
  const first = valid.replace('blockedBy: []', 'blockedBy: [DEMO-2]').replace('blocks: []', 'blocks: [DEMO-2]');
  const second = valid.replace('DEMO-1', 'DEMO-2').replace(uuid, secondId)
    .replace('blockedBy: []', 'blockedBy: [DEMO-1]').replace('blocks: []', 'blocks: [DEMO-1]');
  const check = (a: string, b: string) => checkDraftTexts([{ file: 'one.md', text: a }, { file: 'two.md', text: b }], repository);
  assert.ok(check(first, second).findings.some(({ rule }) => rule === 'no-cycles'));
  assert.match(JSON.stringify(check(valid, valid.replace('DEMO-1', 'DEMO-2')).findings), /duplicate uuid/i);
});

test('installed checker validates a draft against a real Git base and refuses invalid inputs', t => {
  const root = mkdtempSync(join(tmpdir(), 'peanut-drafts-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const drafts = join(root, 'planning');
  mkdirSync(drafts);
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/example.ts'), 'export const example = 1;\n');
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('add', '--', 'src/example.ts');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  const draft = valid.replace('abcdef1', git('rev-parse', 'HEAD'));
  const run = (ref = 'main') => spawnSync(process.execPath, [
    join(scripts, 'check-drafts.ts'), drafts, '--repository', root, '--base-reference', ref,
  ], { cwd: root, env, encoding: 'utf8' });
  assert.equal(run().status, 3);
  writeFileSync(join(drafts, 'issue.md'), draft);
  const allowed = run();
  assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
  assert.equal(run('missing-base').status, 3);
  writeFileSync(join(drafts, 'issue.md'), draft.replace('-4c1e-', '-5c1e-'));
  const rejected = run();
  assert.equal(rejected.status, 1);
  assert.match(rejected.stdout, /UUIDv4/);
});

test('project drafts bind the issue to the declared project, team, milestone and native relations', () => {
  const project = [
    '---', 'id: b309a423-7c17-4b27-85f4-1600ae0a5ac1', 'name: Parser', 'team: DEMO',
    'milestones: [Parser tests]', '---', '## Brief', 'Verify the parser.',
    '## Current state', 'The parser has a test.', '## Milestones', 'Parser tests.',
    '## Out of scope', 'Transport changes.',
  ].join('\n');
  const issue = valid.replace('team: DEMO', 'team: DEMO\nproject: Parser\nmilestone: Parser tests');
  const check = (text: string) => checkDraftTexts([
    { file: 'project.md', text: project }, { file: 'issue.md', text },
  ], repository).findings;
  assert.deepEqual(check(issue), []);
  for (const [before, after] of [
    ['project: Parser', 'project: Other'], ['milestone: Parser tests', 'milestone: Other'],
    ['related: []', 'related: [DEMO-2]'],
  ]) assert.ok(check(issue.replace(before, after)).length, before);
});

test('accepts explicit provisional identifiers and validates paths created by another draft', () => {
  const creator = valid.replace('identifier: DEMO-1', 'identifier: DEMO-P1\nprovisional: true')
    .replace('src/example.ts', 'src/generated.ts').replace('- `src/generated.ts`', '- `src/generated.ts` (new)')
    .replace('blocks: []', 'blocks: [DEMO-P2]');
  const consumer = valid.replace('identifier: DEMO-1', 'identifier: DEMO-P2\nprovisional: true')
    .replace('## Files\n- `src/example.ts`', '## Files\n- `src/generated.ts` (created by DEMO-P1)')
    .replace(uuid, 'ed1468b1-6920-406a-8ce5-5efcb0e8d43e')
    .replace('blockedBy: []', 'blockedBy: [DEMO-P1]');
  assert.deepEqual(checkDraftTexts([
    { file: 'creator.md', text: creator }, { file: 'consumer.md', text: consumer },
  ], repository).findings, []);
  const unblockedCreator = creator.replace('blocks: [DEMO-P2]', 'blocks: []');
  const unblockedConsumer = consumer.replace('blockedBy: [DEMO-P1]', 'blockedBy: []');
  assert.match(JSON.stringify(checkDraftTexts([
    { file: 'creator.md', text: unblockedCreator }, { file: 'consumer.md', text: unblockedConsumer },
  ], repository).findings), /native blocked-by relation/i);
  assert.match(JSON.stringify(findings(valid.replace('identifier: DEMO-1', 'identifier: DEMO-1\nprovisional: true'))), /provisional/i);
  assert.match(JSON.stringify(checkDraftTexts([
    { file: 'creator.md', text: creator }, { file: 'consumer.md', text: consumer.replace('(created by DEMO-P1)', '(created by DEMO-P9)') },
  ], repository).findings), /missing creator/i);
});

test('Backlog mode preserves identity and relation checks while deferring the Ready contract', () => {
  const incomplete = valid.replace(/## Acceptance criteria[\s\S]*?## Files/u, '## Acceptance criteria\nnot ready yet\n## Files')
    .replace('identifier: DEMO-1', 'identifier: DEMO-P1\nprovisional: true');
  assert.ok(checkDraftTexts([{ file: 'issue.md', text: incomplete }], repository).findings.length > 0);
  assert.deepEqual(checkDraftTexts([{ file: 'issue.md', text: incomplete }], repository, { status: 'backlog' }).findings, []);
});

test('helper files are excluded explicitly and JSON output is available', t => {
  const root = mkdtempSync(join(tmpdir(), 'peanut-drafts-helper-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const drafts = join(root, 'planning');
  mkdirSync(drafts);
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/example.ts'), 'export const example = 1;\n');
  const env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root, env });
  execFileSync('git', ['add', '--', 'src/example.ts'], { cwd: root, env });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture'], { cwd: root, env });
  const anchor = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, env, encoding: 'utf8' }).trim();
  writeFileSync(join(drafts, 'issue.md'), valid.replace('abcdef1', anchor));
  writeFileSync(join(drafts, 'brief.md'), 'This is a planning brief, not an issue draft.');
  const result = spawnSync(process.execPath, [join(scripts, 'check-drafts.ts'), drafts, '--helper', 'brief.md', '--json'], {
    cwd: root, env, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { issues: 1, project: false, findings: [], status: 'ready' });
  assert.equal(checkDraftsFolder(drafts, repository, { helpers: ['brief.md'] }).issues, 1);
});

test('Backlog validates the same dependency graph with and without a project draft', () => {
  const first = valid.replace('blockedBy: []','blockedBy: [DEMO-2]').replace('blocks: []','blocks: [DEMO-2]');
  const second = valid.replace(uuid,'ed1468b1-6920-406a-8ce5-5efcb0e8d43e').replace('identifier: DEMO-1','identifier: DEMO-2')
    .replace('blockedBy: []','blockedBy: [DEMO-1]').replace('blocks: []','blocks: [DEMO-1]');
  const project = {file:'project.md',text:'---\nid: b309a423-7c17-4b27-85f4-1600ae0a5ac1\nname: Parser\nteam: DEMO\nmilestones: [Tests]\n---\n'};
  const dangling = {file:'a.md',text:valid.replace('related: []','related: [DEMO-99]')};
  assert.ok(checkDraftTexts([project,dangling], repository, {status:'backlog'}).findings.some(finding => finding.rule === 'relations-resolve'));
  const external = {...project,text:project.text.replace('team: DEMO','team: DEMO\nexternal: [DEMO-99]')};
  assert.deepEqual(checkDraftTexts([external,dangling], repository, {status:'backlog'}).findings,[]);
  for (const extra of [[],[project]]) {
    const run = (a: string, b: string) => checkDraftTexts([...extra,{file:'a.md',text:a},{file:'b.md',text:b}], repository, {status:'backlog'}).findings;
    assert.ok(run(first,second).some(finding => finding.rule === 'no-cycles'));
    const acyclic = first.replace('blockedBy: [DEMO-2]','blockedBy: []');
    assert.deepEqual(run(acyclic,second.replace('blocks: [DEMO-1]','blocks: []')),[]);
    assert.ok(run(acyclic,second).some(finding => finding.message.includes('reciprocate')));
  }
});

test('inline formatting preserves a dependency while fenced example input stays literal', () => {
  assert.deepEqual(findings(valid.replace('Verify the result of the example.', 'Encode `UTF-8` and compute SHA-256.')),[]);
  const dependency = 'This depends on `DEMO-P2`.';
  const withReference = valid.replace('Verify the result of the example.',dependency);
  assert.ok(findings(withReference).some(finding => finding.rule === 'dependencies-are-relations'));
  assert.deepEqual(findings(withReference.replace('blockedBy: []','blockedBy: [DEMO-P2]')),[]);
  assert.deepEqual(findings(withReference.replace(dependency,'Example input:\n```text\nDEMO-P2\n```')),[]);
});
