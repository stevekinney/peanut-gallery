import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Runner = (argumentsList: string[]) => { status: number | null; stdout: string; stderr: string };
const usage = 'Usage: node merge-guard.ts <--check|--merge> <owner/repository> <pull-request-number>';
const markerStart = '<!-- codex-review-state:v1';
const revisionPattern = /^[a-f0-9]{40}$/u;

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
  if (!latest) return '[gate-missing] No GitHub Actions gate check on this head.';
  if (latest.status !== 'completed') return `[gate-not-finished] The latest gate is ${String(latest.status)}.`;
  if (latest.conclusion !== 'success') return `[gate-not-successful] The latest gate concluded ${String(latest.conclusion)}.`;
}

function reviewProblem(comments: Record<string, unknown>[], head: string) {
  const latest = comments.findLast(({ author, body }) => {
    const login = author && object(author).login;
    return (login === 'chatgpt-codex-connector' || login === 'chatgpt-codex-connector[bot]') &&
      typeof body === 'string' && body.includes(markerStart);
  });
  if (!latest) return '[review-missing] No Codex review summary.';
  const markers = [...String(latest.body).matchAll(/<!-- codex-review-state:v1 (.*?) -->/gsu)];
  let review: Record<string, unknown>;
  try {
    assert.equal(markers.length, 1);
    review = object(object(JSON.parse(markers[0][1])).code_review);
  } catch {
    return '[review-marker-malformed] The latest Codex review marker is invalid.';
  }
  if (review.status !== 'completed') return `[review-not-completed] Codex review is ${String(review.status)}.`;
  if (review.commit_sha !== head) return '[review-of-other-commit] Codex reviewed a different commit.';
}

function pullProblem(pull: Record<string, unknown>) {
  if (pull.state !== 'OPEN' || pull.isDraft !== false || pull.baseRefName !== 'main') {
    return '[pull-request] Expected an open, ready pull request targeting main.';
  }
  if (pull.mergeable !== 'MERGEABLE') return `[mergeability] GitHub reports ${String(pull.mergeable)}.`;
  if (pull.mergeStateStatus === 'BEHIND') return '[behind-base] GitHub reports the head is behind main.';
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
    const { behind_by: behind } = object(api(runner, ['api', `repos/${repository}/compare/${base}...${head}`]));
    assert.ok(typeof behind === 'number' && Number.isSafeInteger(behind) && behind >= 0, 'Invalid behind_by');
    const threads = allNodes(read, 'reviewThreads', 'isResolved');
    const comments = allNodes(read, 'comments', 'author { login } body');
    const problems = [
      pullProblem(pull),
      behind > 0 ? `[behind-base] Head is behind main by ${behind} commit(s).` : undefined,
      threads.some(thread => thread.isResolved !== true) ? '[unresolved-thread] At least one review thread is unresolved.' : undefined,
      reviewProblem(comments, head),
      gateProblem(runner, repository, head),
    ].filter(Boolean);
    if (problems.length) {
      report(problems.join('\n'));
      return 3;
    }
    const fresh = snapshot();
    if (fresh.head !== head || fresh.base !== base) {
      report('[revision-changed] The pull request head or main changed during verification.');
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
        report('[merge-pending] GitHub accepted the merge request and has yet to report a merge.');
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
    report(error instanceof Error ? error.message : String(error));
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
