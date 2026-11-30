import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Runner = (argumentsList: string[]) => { status: number | null; stdout: string; stderr: string };
export type RequiredBot = Readonly<{
  id: string;
  logins: readonly string[];
  marker: string;
  receipt: Readonly<{
    path: readonly string[];
    status: string;
    revision: string;
    completed: string;
  }>;
}>;
const usage = 'Usage: node merge-guard.ts <--check|--merge> <owner/repository> <pull-request-number>';
const markerStart = '<!-- codex-review-state:v1';
const revisionPattern = /^[a-f0-9]{40}$/u;
const defaultCodexBot: RequiredBot = Object.freeze({
  id: 'codex',
  logins: Object.freeze(['chatgpt-codex-connector', 'chatgpt-codex-connector[bot]']),
  marker: markerStart,
  receipt: Object.freeze({ path: Object.freeze(['code_review']), status: 'status', revision: 'commit_sha', completed: 'completed' }),
});
export const DEFAULT_REQUIRED_BOTS: readonly RequiredBot[] = Object.freeze([defaultCodexBot]);

function object(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object');
  return value as Record<string, unknown>;
}

function array(value: unknown): unknown[] {
  assert.ok(Array.isArray(value), 'Expected a JSON array');
  return value;
}

function readRepository(runner: Runner, owner: string, name: string, number: string, selection: string, after?: string) {
  const query = `query($owner:String!,$name:String!,$number:Int!${after ? ',$after:String!' : ''}) {
    repository(owner:$owner,name:$name) { ${selection} }
  }`;
  const response = object(api(runner, ['api', 'graphql', '-f', `query=${query}`,
    '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`,
    ...(after ? ['-f', `after=${after}`] : []),
  ]));
  assert.equal(response.errors, undefined, 'GitHub returned GraphQL errors');
  return object(object(response.data).repository);
}

function api(runner: Runner, argumentsList: string[]): unknown {
  const result = runner(argumentsList);
  if (result.status !== 0) throw new Error(result.stderr.trim() || `gh exited with status ${result.status}`);
  return JSON.parse(result.stdout);
}

export function loadRequiredBots(runner: Runner, repository: string, base: string): readonly RequiredBot[] {
  function findEntry(treeReference: string, name: string) {
    const tree = object(api(runner, ['api', `repos/${repository}/git/trees/${treeReference}`]));
    assert.equal(tree.truncated, false, 'GitHub returned an incomplete base tree');
    const entries = array(tree.tree).map(object);
    assert.ok(entries.every(entry => typeof entry.path === 'string'), 'Invalid base tree entry');
    return entries.find(entry => entry.path === name);
  }
  const directory = findEntry(base, '.github');
  if (!directory) return DEFAULT_REQUIRED_BOTS;
  assert.ok(directory.type === 'tree' && typeof directory.sha === 'string' && revisionPattern.test(directory.sha), 'Invalid .github directory');
  const policy = findEntry(directory.sha, 'required-review-bots.json');
  if (!policy) return DEFAULT_REQUIRED_BOTS;
  assert.equal(policy.type, 'blob', 'Required bot policy is not a file');
  assert.ok(typeof policy.sha === 'string' && /^[a-f0-9]{40}$/u.test(policy.sha), 'Required bot policy has no valid blob SHA');
  const blob = object(api(runner, ['api', `repos/${repository}/git/blobs/${policy.sha}`]));
  assert.equal(blob.encoding, 'base64', 'Required bot policy is not base64 encoded');
  assert.ok(typeof blob.content === 'string' && blob.content, 'Required bot policy has no content');
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(blob.content.replace(/\s/gu, ''), 'base64').toString('utf8'));
  } catch {
    throw new Error('Required bot policy is not valid JSON');
  }
  const value = object(parsed);
  const bots = array(value.requiredBots).map(object) as RequiredBot[];
  validateRoster(bots);
  return bots;
}

function allNodes(read: (selection: string, after?: string) => Record<string, unknown>, connection: string, selection: string) {
  const nodes: Record<string, unknown>[] = [];
  const cursors = new Set<string>();
  let after: string | undefined;
  for (;;) {
    const page = object(read(`${connection}(first:100${after ? ',after:$after' : ''}) {
      pageInfo { hasNextPage endCursor } nodes { ${selection} }
    }`, after)[connection]);
    nodes.push(...array(page.nodes).map(object));
    const { hasNextPage, endCursor } = object(page.pageInfo);
    assert.equal(typeof hasNextPage, 'boolean', 'Missing pagination state');
    if (!hasNextPage) return nodes;
    assert.ok(typeof endCursor === 'string' && endCursor && !cursors.has(endCursor), 'Missing or repeated pagination cursor');
    cursors.add(endCursor);
    after = endCursor;
  }
}

function gateProblem(runner: Runner, repository: string, head: string) {
  const pages = array(api(runner, ['api', '--paginate', '--slurp',
    `repos/${repository}/commits/${head}/check-runs?check_name=gate&filter=all&per_page=100`,
  ]));
  assert.ok(pages.length > 0, 'Missing check-run response pages');
  const checks = pages.flatMap(page => array(object(page).check_runs)).map(object);
  let latest: Record<string, unknown> | undefined;
  for (const check of checks) {
    assert.ok(typeof check.id === 'number' && Number.isSafeInteger(check.id), 'Invalid check run ID');
    if (check.name !== 'gate' || check.head_sha !== head ||
      !check.app || object(check.app).slug !== 'github-actions') continue;
    if (!latest || check.id > Number(latest.id)) latest = check;
  }
  if (!latest) return '[gate-missing] No GitHub Actions gate check on this head. Resolve conflicts and trigger the required workflow for this head.';
  if (latest.status !== 'completed') return `[gate-not-finished] The latest gate is ${String(latest.status)}. Wait for its terminal result.`;
  if (latest.conclusion !== 'success') return `[gate-not-successful] The latest gate concluded ${String(latest.conclusion)}. Inspect the failed job, correct its cause and rerun the checks.`;
}

function requiredBotProblem(comments: Record<string, unknown>[], head: string, bot: RequiredBot) {
  const label = (kind: 'missing' | 'malformed' | 'not-completed' | 'of-other-commit') => bot.id === 'codex' ? {
    missing: '[review-missing] No Codex review summary.',
    malformed: '[review-marker-malformed] The latest Codex review marker is invalid.',
    'not-completed': '',
    'of-other-commit': '[review-of-other-commit] Codex reviewed a different commit.',
  }[kind] : undefined;
  const latest = comments.findLast(({ author, body }) => {
    if (!author) return false;
    const actor = object(author);
    const login = actor.login;
    return actor.__typename === "Bot" && typeof login === "string" && bot.logins.some(alias => botLogin(alias) === botLogin(login)) && typeof body === 'string' && body.includes(bot.marker);
  });
  if (!latest) return label('missing') ?? `[bot-missing:${bot.id}] No ${bot.id} review receipt.`;
  const markerPattern = new RegExp(`${escapeRegExp(bot.marker)}\\s+(.*?)\\s*-->`, 'su');
  const match = String(latest.body).match(markerPattern);
  let receipt: Record<string, unknown>;
  try {
    assert.ok(match, 'missing marker payload');
    let value: unknown = JSON.parse(match[1]);
    for (const key of bot.receipt.path) value = object(value)[key];
    receipt = object(value);
  } catch {
    return label('malformed') ?? `[bot-malformed:${bot.id}] The latest ${bot.id} receipt is invalid.`;
  }
  if (receipt[bot.receipt.status] !== bot.receipt.completed) {
    return bot.id === 'codex' ? `[review-not-completed] Codex review is ${String(receipt[bot.receipt.status])}.` :
      `[bot-not-completed:${bot.id}] ${bot.id} review is ${String(receipt[bot.receipt.status])}.`;
  }
  if (receipt[bot.receipt.revision] !== head) return label('of-other-commit') ?? `[bot-of-other-commit:${bot.id}] ${bot.id} reviewed a different commit.`;
}

function escapeRegExp(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'); }

function botLogin(login: string) {
  return login.toLowerCase().replace(/\[bot\]$/u, '');
}

function validateRoster(roster: readonly RequiredBot[]) {
  assert.ok(roster.length > 0, 'Required bot roster cannot be empty');
  const ids = new Set<string>();
  const authors = new Set<string>();
  for (const bot of roster) {
    assert.ok(/^[a-z][a-z0-9-]*$/u.test(bot.id), 'Invalid required bot ID');
    assert.ok(!ids.has(bot.id), `Duplicate required bot ID: ${bot.id}`);
    ids.add(bot.id);
    assert.ok(bot.logins.length > 0 && bot.logins.every(login => typeof login === 'string' && login), `Invalid logins for ${bot.id}`);
    const logins = new Set(bot.logins.map(botLogin));
    for (const login of logins) {
      assert.ok(!authors.has(login), 'Required bots must have distinct publishing accounts');
      authors.add(login);
    }
    assert.ok(typeof bot.marker === 'string' && bot.marker, `Invalid marker for ${bot.id}`);
    assert.ok(bot.receipt.path.length > 0 && bot.receipt.path.every(key => typeof key === 'string' && key), `Invalid receipt path for ${bot.id}`);
    assert.ok([bot.receipt.status, bot.receipt.revision, bot.receipt.completed].every(value => typeof value === 'string' && value.trim()), `Invalid receipt schema for ${bot.id}`);
  }
  const codex = roster.find(bot => bot.id === defaultCodexBot.id);
  assert.deepEqual(codex, defaultCodexBot, 'Required bot roster cannot weaken the default Codex check');
}

function pullProblem(pull: Record<string, unknown>) {
  if (pull.state !== 'OPEN' || pull.isDraft !== false || pull.baseRefName !== 'main') {
    return '[pull-request] Expected an open, ready pull request targeting main. Verify the target, open state and ready-for-review status.';
  }
  if (pull.mergeable !== 'MERGEABLE') return `[mergeability] GitHub reports ${String(pull.mergeable)}. Resolve conflicts or wait for GitHub to calculate mergeability.`;
  if (pull.mergeStateStatus === 'BEHIND') return '[behind-base] GitHub reports the head is behind main. Integrate the current base, push and renew reviews.';
}

/** Exit 0 on success, 2 on usage, 3 on refusal, and 4 on provider or data failure. */
export function runMergeGuard(argumentsList: readonly string[], runner: Runner, report: (message: string) => void): number {
  if (argumentsList.length === 1 && argumentsList[0] === '--help') {
    report(usage);
    return 0;
  }
  const [mode, repository, number] = argumentsList;
  if (argumentsList.length !== 3 || (mode !== '--check' && mode !== '--merge') ||
    !/^[\w-]+\/[\w.-]+$/u.test(repository ?? '') || !/^[1-9]\d*$/u.test(number ?? '') ||
    Number(number) > 2_147_483_647) {
    report(usage);
    return 2;
  }
  const [owner, name] = repository.split('/');
  const query = (selection: string, after?: string) => readRepository(runner, owner, name, number, selection, after);
  const pullSelection = (selection: string) => `pullRequest(number:$number) { ${selection} }`;
  const read = (selection: string, after?: string) => object(query(pullSelection(selection), after).pullRequest);
  const snapshot = () => {
    const metadata = pullSelection('state isDraft baseRefName headRefOid mergeable mergeStateStatus');
    const result = query(`ref(qualifiedName:"refs/heads/main") { target { oid } } ${metadata}`);
    const pull = object(result.pullRequest);
    const head = pull.headRefOid;
    const base = result.ref && object(object(result.ref).target).oid;
    assert.ok(typeof head === 'string' && revisionPattern.test(head), 'Missing or invalid GitHub head revision');
    assert.ok(typeof base === 'string' && revisionPattern.test(base), 'Missing or invalid GitHub main ref');
    return { pull, head, base };
  };
  try {
    const { pull, head, base } = snapshot();
    const roster = loadRequiredBots(runner, repository, base);
    const { behind_by: behind } = object(api(runner, ['api', `repos/${repository}/compare/${base}...${head}`]));
    assert.ok(typeof behind === 'number' && Number.isSafeInteger(behind) && behind >= 0, 'Invalid behind_by');
    const threads = allNodes(read, 'reviewThreads', 'isResolved');
    const comments = allNodes(read, 'comments', 'author { __typename login } body');
    const problems = [
      pullProblem(pull),
      behind > 0 ? `[behind-base] Head is behind main by ${behind} commit(s). Integrate the current base, push and renew reviews.` : undefined,
      threads.some(thread => thread.isResolved !== true) ? '[unresolved-thread] At least one review thread is unresolved. Address the finding and resolve the thread.' : undefined,
      ...roster.map(bot => {
        const problem = requiredBotProblem(comments, head, bot);
        if (!problem) return undefined;
        const action = problem.includes('not-completed') ? 'Wait for completion' :
          bot.id === 'codex' ? 'Request @codex review on the pull request' : `Re-request ${bot.id} using its documented trigger`;
        return `${problem} ${action} for head ${head} and check the published receipt again.`;
      }),
      gateProblem(runner, repository, head),
    ].filter(Boolean);
    if (problems.length) {
      report(problems.join('\n'));
      return 3;
    }
    const fresh = snapshot();
    if (fresh.head !== head || fresh.base !== base) {
      report('[revision-changed] The pull request head or main changed during verification. Read the new revisions and rerun the guard.');
      return 3;
    }
    const problem = pullProblem(fresh.pull);
    if (problem) {
      report(problem);
      return 3;
    }
    if (mode === '--merge') {
      const result = runner(['pr', 'merge', number, '--repo', repository, '--squash', '--match-head-commit', head]);
      if (result.status !== 0) throw new Error(result.stderr.trim() || 'GitHub refused the merge');
      const outcome = read('state mergeCommit { oid }');
      if (outcome.state !== 'MERGED') {
        report('[merge-pending] GitHub accepted the merge request and has yet to report a merge. Read back the pull request state before retrying.');
        return 3;
      }
      const { oid } = object(outcome.mergeCommit);
      assert.ok(typeof oid === 'string' && revisionPattern.test(oid), 'Missing or invalid merge commit');
      report(`MERGED ${repository}#${number} at ${oid} (head ${head})`);
      return 0;
    }
    report(`ALLOWED ${repository}#${number} at ${head}`);
    return 0;
  } catch (error) {
    report(`${error instanceof Error ? error.message : String(error)} Check repository access, the required-bot roster and the provider response before retrying.`);
    return 4;
  }
}

const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = runMergeGuard(process.argv.slice(2), argumentsList => {
    const { status, stdout, stderr, error } = spawnSync('gh', argumentsList,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
    return { status, stdout, stderr: error?.message ?? stderr };
  }, console.log);
}
