import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { configurationFile, parseConfigurationText, type ProjectConfiguration, type RequiredBot } from '../../setup/scripts/project-configuration.ts';

export type { RequiredBot };
type Runner = (argumentsList: string[]) => { status: number | null; stdout: string; stderr: string };
const usage = 'Usage: node merge-guard.ts <--check|--merge> <owner/repository> <pull-request-number>';
const revisionPattern = /^[a-f0-9]{40}$/u;
const legacyBotPolicy = 'required-review-bots.json';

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

/**
 * Read the project configuration from the base commit, never from the pull request, so a change
 * under review cannot relax its own merge requirements.
 */
export function loadBaseConfiguration(runner: Runner, repository: string, base: string): ProjectConfiguration {
  function entries(treeReference: string) {
    const tree = object(api(runner, ['api', `repos/${repository}/git/trees/${treeReference}`]));
    assert.equal(tree.truncated, false, 'GitHub returned an incomplete base tree');
    const rows = array(tree.tree).map(object);
    assert.ok(rows.every(entry => typeof entry.path === 'string'), 'Invalid base tree entry');
    return rows;
  }
  const root = entries(base);
  const file = root.find(entry => entry.path === configurationFile);
  if (!file) {
    const directory = root.find(entry => entry.path === '.github');
    if (directory && directory.type === 'tree' && typeof directory.sha === 'string' && revisionPattern.test(directory.sha) &&
        entries(directory.sha).some(entry => entry.path === legacyBotPolicy)) {
      throw new Error(`The base still has .github/${legacyBotPolicy}. Move its requiredBots into merge.requiredBots in ${configurationFile} and delete the old file.`);
    }
    return parseConfigurationText('{}');
  }
  assert.equal(file.type, 'blob', `${configurationFile} is not a file`);
  assert.ok(typeof file.sha === 'string' && revisionPattern.test(file.sha), `${configurationFile} has no valid blob SHA`);
  const blob = object(api(runner, ['api', `repos/${repository}/git/blobs/${file.sha}`]));
  assert.equal(blob.encoding, 'base64', `${configurationFile} is not base64 encoded`);
  assert.ok(typeof blob.content === 'string' && blob.content, `${configurationFile} has no content`);
  return parseConfigurationText(Buffer.from(blob.content.replace(/\s/gu, ''), 'base64').toString('utf8'));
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

const passing = new Set(['success', 'neutral', 'skipped']);

/**
 * With named checks, each must have succeeded on this head. With none named, every check run
 * reported for the head must have passed, and there must be at least one: an empty list means CI
 * never ran, which is how a conflicted pull request looks. `requiredChecks: []` turns the check off.
 */
function checkProblems(runner: Runner, repository: string, head: string, required: readonly string[] | undefined) {
  if (required?.length === 0) return [];
  const pages = array(api(runner, ['api', '--paginate', '--slurp',
    `repos/${repository}/commits/${head}/check-runs?filter=all&per_page=100`,
  ]));
  assert.ok(pages.length > 0, 'Missing check-run response pages');
  const latest = new Map<string, Record<string, unknown>>();
  for (const check of pages.flatMap(page => array(object(page).check_runs)).map(object)) {
    assert.ok(typeof check.id === 'number' && Number.isSafeInteger(check.id), 'Invalid check run ID');
    assert.ok(typeof check.name === 'string' && check.name, 'Invalid check run name');
    if (check.head_sha !== head) continue;
    // Two providers may publish the same name. Only a rerun by the same provider replaces an earlier result.
    const provider = check.app === null || check.app === undefined ? '' : String(object(check.app).id ?? '');
    const key = provider + '\n' + check.name;
    const newest = latest.get(key);
    if (!newest || check.id > Number(newest.id)) latest.set(key, check);
  }
  const named = new Map<string, Record<string, unknown>[]>();
  for (const check of latest.values()) named.set(String(check.name), [...(named.get(String(check.name)) ?? []), check]);
  if (!required && latest.size === 0) {
    return ['[check-missing] No check has run on this head. Resolve conflicts and trigger the required workflow for this head.'];
  }
  return [...new Set((required ?? [...named.keys()].sort()).flatMap(name => (named.get(name) ?? [undefined]).map(check => {
    if (!check) return `[check-missing:${name}] No ${name} check on this head. Resolve conflicts and trigger the required workflow for this head.`;
    if (check.status !== 'completed') return `[check-not-finished:${name}] The latest ${name} check is ${String(check.status)}. Wait for its terminal result.`;
    if (!passing.has(String(check.conclusion))) return `[check-not-successful:${name}] The latest ${name} check concluded ${String(check.conclusion)}. Inspect the failed job, correct its cause and rerun the checks.`;
    return undefined;
  })).filter((problem): problem is string => Boolean(problem)))];
}

function requiredBotProblem(comments: Record<string, unknown>[], head: string, bot: RequiredBot) {
  const latest = comments.findLast(({ author, body }) => {
    if (!author) return false;
    const actor = object(author);
    const login = actor.login;
    return actor.__typename === "Bot" && typeof login === "string" && bot.logins.some(alias => botLogin(alias) === botLogin(login)) && typeof body === 'string' && body.includes(bot.marker);
  });
  if (!latest) return `[bot-missing:${bot.id}] No ${bot.id} review receipt.`;
  const markerPattern = new RegExp(`${escapeRegExp(bot.marker)}\\s+(.*?)\\s*-->`, 'su');
  const match = String(latest.body).match(markerPattern);
  let receipt: Record<string, unknown>;
  try {
    assert.ok(match, 'missing marker payload');
    let value: unknown = JSON.parse(match[1]);
    for (const key of bot.receipt.path) value = object(value)[key];
    receipt = object(value);
  } catch {
    return `[bot-malformed:${bot.id}] The latest ${bot.id} receipt is invalid.`;
  }
  if (receipt[bot.receipt.status] !== bot.receipt.completed) {
    return `[bot-not-completed:${bot.id}] ${bot.id} review is ${String(receipt[bot.receipt.status])}.`;
  }
  if (receipt[bot.receipt.revision] !== head) return `[bot-of-other-commit:${bot.id}] ${bot.id} reviewed a different commit.`;
}

function escapeRegExp(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'); }

function botLogin(login: string) {
  return login.toLowerCase().replace(/\[bot\]$/u, '');
}

function pullProblem(pull: Record<string, unknown>, branch: string) {
  if (pull.state !== 'OPEN' || pull.isDraft !== false || pull.baseRefName !== branch) {
    return `[pull-request] Expected an open, ready pull request targeting ${branch}. Verify the target, open state and ready-for-review status.`;
  }
  if (pull.mergeable !== 'MERGEABLE') return `[mergeability] GitHub reports ${String(pull.mergeable)}. Resolve conflicts or wait for GitHub to calculate mergeability.`;
  if (pull.mergeStateStatus === 'BEHIND') return `[behind-base] GitHub reports the head is behind ${branch}. Integrate the current base, push and renew reviews.`;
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
    const metadata = pullSelection('state isDraft baseRefName baseRef { target { oid } } headRefOid mergeable mergeStateStatus');
    const result = query(`defaultBranchRef { name } ${metadata}`);
    const pull = object(result.pullRequest);
    const head = pull.headRefOid;
    const base = pull.baseRef && object(object(pull.baseRef).target).oid;
    const defaultBranch = result.defaultBranchRef && object(result.defaultBranchRef).name;
    assert.ok(typeof head === 'string' && revisionPattern.test(head), 'Missing or invalid GitHub head revision');
    assert.ok(typeof base === 'string' && revisionPattern.test(base), 'Missing or invalid GitHub base ref');
    assert.ok(typeof defaultBranch === 'string' && defaultBranch, 'Missing GitHub default branch');
    return { pull, head, base, defaultBranch };
  };
  try {
    const { pull, head, base, defaultBranch } = snapshot();
    const configuration = loadBaseConfiguration(runner, repository, base);
    const branch = configuration.baseBranch ?? defaultBranch;
    const { behind_by: behind } = object(api(runner, ['api', `repos/${repository}/compare/${base}...${head}`]));
    assert.ok(typeof behind === 'number' && Number.isSafeInteger(behind) && behind >= 0, 'Invalid behind_by');
    const threads = allNodes(read, 'reviewThreads', 'isResolved');
    const bots = configuration.merge.requiredBots;
    const comments = bots.length ? allNodes(read, 'comments', 'author { __typename login } body') : [];
    const problems = [
      pullProblem(pull, branch),
      behind > 0 ? `[behind-base] Head is behind ${branch} by ${behind} commit(s). Integrate the current base, push and renew reviews.` : undefined,
      threads.some(thread => thread.isResolved !== true) ? '[unresolved-thread] At least one review thread is unresolved. Address the finding and resolve the thread.' : undefined,
      ...bots.map(bot => {
        const problem = requiredBotProblem(comments, head, bot);
        if (!problem) return undefined;
        const action = problem.includes('not-completed') ? 'Wait for completion' : `Re-request ${bot.id} using its documented trigger`;
        return `${problem} ${action} for head ${head} and check the published receipt again.`;
      }),
      ...checkProblems(runner, repository, head, configuration.merge.requiredChecks),
    ].filter(Boolean);
    if (problems.length) {
      report(problems.join('\n'));
      return 3;
    }
    const fresh = snapshot();
    if (fresh.head !== head || fresh.base !== base) {
      report(`[revision-changed] The pull request head or ${branch} changed during verification. Read the new revisions and rerun the guard.`);
      return 3;
    }
    const problem = pullProblem(fresh.pull, branch);
    if (problem) {
      report(problem);
      return 3;
    }
    if (mode === '--merge') {
      const result = runner(['pr', 'merge', number, '--repo', repository, '--' + configuration.merge.method, '--match-head-commit', head]);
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
    report(`${error instanceof Error ? error.message : String(error)} Check repository access, the project configuration on the base and the provider response before retrying.`);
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
