import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runMergeGuard } from '../plugin/skills/delivery/scripts/merge-guard.ts';

const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const repository = 'example/project';
const bot = 'chatgpt-codex-connector';
const marker = (commit = head, status = 'completed') =>
  `<!-- codex-review-state:v1 {"code_review":{"commit_sha":"${commit}","status":"${status}"}} -->`;
const comment = (body = marker(), login = bot) => ({ author: { login }, body });
const check = (id = 2, conclusion: string | null = 'success', status = 'completed') =>
  ({ id, name: 'gate', head_sha: head, status, conclusion, app: { slug: 'github-actions' } });

function scenario(options: {
  behind?: number | null;
  laterThread?: boolean;
  missingCursor?: boolean;
  changedHead?: boolean;
  changedBase?: boolean;
  graphError?: boolean;
  checks?: ReturnType<typeof check>[][];
  comments?: ReturnType<typeof comment>[];
  state?: string;
  mergeable?: string;
  failMerge?: boolean;
  queued?: boolean;
} = {}) {
  const commands: string[][] = [];
  const reports: string[] = [];
  let metadataReads = 0;
  const response = (value: unknown) => ({ status: 0, stdout: JSON.stringify(value), stderr: '' });
  const code = (mode: '--check' | '--merge' = '--merge') => runMergeGuard(
    [mode, repository, '7'],
    (argumentsList) => {
      commands.push(argumentsList);
      const argumentsText = argumentsList.join(' ');
      if (argumentsText.startsWith('pr merge ')) {
        return options.failMerge ? { status: 1, stdout: '', stderr: 'Head changed' } : response({});
      }
      if (argumentsText.includes('/compare/')) {
        assert.ok(argumentsText.includes(`/compare/${base}...${head}`));
        return response({ behind_by: options.behind === undefined ? 0 : options.behind });
      }
      if (argumentsText.includes('/check-runs?')) {
        assert.ok(argumentsText.includes(`/commits/${head}/check-runs?check_name=gate&filter=all`));
        assert.ok(argumentsList.includes('--paginate') && argumentsList.includes('--slurp'));
        return response((options.checks ?? [[check()]]).map(check_runs => ({ check_runs })));
      }
      const second = argumentsList.includes('after=next');
      const pageInfo = { hasNextPage: !second, endCursor: options.missingCursor ? null : 'next' };
      let pullRequest: unknown;
      if (argumentsText.includes('reviewThreads(')) {
        pullRequest = { reviewThreads: { pageInfo, nodes: [{ isResolved: !second || !options.laterThread }] } };
      } else if (argumentsText.includes('comments(')) {
        pullRequest = { comments: { pageInfo, nodes: second ? options.comments ?? [comment()] : [] } };
      } else if (argumentsText.includes('mergeCommit')) {
        pullRequest = options.queued ? { state: 'OPEN', mergeCommit: null } : { state: 'MERGED', mergeCommit: { oid: base } };
      } else {
        metadataReads++;
        pullRequest = {
          state: options.state ?? 'OPEN', isDraft: false, baseRefName: 'main',
          baseRefOid: options.changedBase && metadataReads > 1 ? head : base,
          headRefOid: options.changedHead && metadataReads > 1 ? base : head,
          mergeable: options.mergeable ?? 'MERGEABLE', mergeStateStatus: 'CLEAN',
        };
      }
      return response({ data: { repository: { pullRequest } }, ...(options.graphError ? { errors: [{ message: 'partial' }] } : {}) });
    },
    (message) => reports.push(message),
  );
  return { code, commands, reports };
}

test('check mode never writes and merge mode matches the head that passed', () => {
  const dry = scenario();
  assert.equal(dry.code('--check'), 0);
  assert.ok(dry.commands.every(command => command[0] === 'api'));
  const live = scenario();
  assert.equal(live.code(), 0);
  assert.deepEqual(live.commands.at(-2), ['pr', 'merge', '7', '--repo', repository, '--squash', '--match-head-commit', head]);
  assert.equal(live.commands.filter(command => command.includes('after=next')).length, 2);
});

test('only the newest gate on this head counts, including a rerun on a later page', () => {
  assert.equal(scenario({ checks: [[check(1, 'failure')], [check()]] }).code('--check'), 0);
  assert.equal(scenario({ checks: [[check(1)], [check(2, null, 'in_progress')]] }).code('--check'), 3);
});

const refusals: [string, Parameters<typeof scenario>[0], number, RegExp][] = [
  ['behind but CLEAN', { behind: 2 }, 3, /behind-base/],
  ['unresolved on page two', { laterThread: true }, 3, /unresolved-thread/],
  ['missing pagination cursor', { missingCursor: true }, 4, /cursor/],
  ['partial GraphQL response', { graphError: true }, 4, /GraphQL/],
  ['absent ancestry', { behind: null }, 4, /behind_by/],
  ['no CI', { checks: [[]] }, 3, /gate-missing/],
  ['failure on newer CI', { checks: [[check(1)], [check(2, 'failure')]] }, 3, /gate-not-successful/],
  ['wrong CI publisher', { checks: [[{ ...check(), app: { slug: 'other' } }]] }, 3, /gate-missing/],
  ['wrong head on newer review', { comments: [comment(), comment(marker(base))] }, 3, /review-of-other-commit/],
  ['review in progress', { comments: [comment(marker(head, 'running'))] }, 3, /review-not-completed/],
  ['malformed newer review', { comments: [comment(), comment('<!-- codex-review-state:v1 broken')] }, 3, /review-marker-malformed/],
  ['spoofed review', { comments: [comment(marker(), 'someone-else')] }, 3, /review-missing/],
  ['conflicting pull request', { mergeable: 'CONFLICTING' }, 3, /mergeability/],
  ['unknown mergeability', { mergeable: 'UNKNOWN' }, 3, /mergeability/],
  ['closed pull request', { state: 'CLOSED' }, 3, /pull-request/],
  ['head moved before merge', { changedHead: true }, 3, /revision-changed/],
  ['base moved before merge', { changedBase: true }, 3, /revision-changed/],
];

for (const [name, options, exit, reason] of refusals) {
  test(`refuses ${name} without writing`, () => {
    const attempt = scenario(options);
    assert.equal(attempt.code(), exit);
    assert.match(attempt.reports.join('\n'), reason);
    assert.ok(attempt.commands.every(command => command[0] === 'api'));
  });
}

test('reports GitHub rejecting the matched-head merge', () => {
  const attempt = scenario({ failMerge: true });
  assert.equal(attempt.code(), 4);
  assert.match(attempt.reports.join('\n'), /Head changed/);
});

test('requires GitHub to confirm the merge before printing a receipt', () => {
  const attempt = scenario({ queued: true });
  assert.equal(attempt.code(), 3);
  assert.match(attempt.reports.join('\n'), /merge-pending/);
  assert.doesNotMatch(attempt.reports.join('\n'), /MERGED/);
});
