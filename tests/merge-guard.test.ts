import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { RequiredBot } from '../plugin/skills/delivery/scripts/merge-guard.ts';

const installedPluginRoot = process.env.PEANUT_GALLERY_PLUGIN_ROOT;
const mergeGuardScript = installedPluginRoot
  ? join(installedPluginRoot, 'skills/delivery/scripts/merge-guard.ts')
  : fileURLToPath(new URL('../plugin/skills/delivery/scripts/merge-guard.ts', import.meta.url));
const mergeGuardModule: typeof import('../plugin/skills/delivery/scripts/merge-guard.ts') = await import(installedPluginRoot
  ? pathToFileURL(mergeGuardScript).href
  : '../plugin/skills/delivery/scripts/merge-guard.ts');
const { runMergeGuard } = mergeGuardModule;

const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const advancedBase = 'c'.repeat(40);
const repository = 'example/project';
const legacyTree = 'f'.repeat(40);
const bot = 'example-reviewer';
const reviewBot: RequiredBot = {
  id: 'example', logins: [bot, bot + '[bot]'], marker: '<!-- example-review:v1',
  receipt: { path: ['code_review'], status: 'status', revision: 'commit_sha', completed: 'completed' },
};
const withBot = { merge: { requiredBots: [reviewBot] } };
const marker = (commit = head, status = 'completed') =>
  `<!-- example-review:v1 {"code_review":{"commit_sha":"${commit}","status":"${status}"}} -->`;
const comment = (body = marker(), login = bot, __typename = "Bot") => ({ author: { login, __typename }, body });
const check = (id = 2, conclusion: string | null = 'success', status = 'completed', name = 'gate', provider?: number) =>
  ({ id, name, head_sha: head, status, conclusion, ...(provider === undefined ? {} : { app: { id: provider } }) });

function scenario(options: {
  behind?: number | null;
  laterThread?: boolean;
  missingCursor?: boolean;
  changedHead?: boolean;
  changedBase?: boolean;
  baseTip?: string | null;
  baseRefName?: string;
  defaultBranch?: string;
  configuration?: Record<string, unknown> | string;
  legacyPolicy?: boolean;
  graphError?: boolean;
  checks?: ReturnType<typeof check>[][];
  comments?: ReturnType<typeof comment>[];
  state?: string;
  mergeable?: string;
  failMerge?: boolean;
  queued?: boolean;
  incompleteTree?: boolean;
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
        const comparison = argumentsList.find(argument => argument.includes('/compare/'));
        assert.equal(comparison?.endsWith(`...${head}`), true);
        const behind = comparison?.includes(`/compare/${advancedBase}...`) ? 1 : 0;
        return response({ behind_by: options.behind === undefined ? behind : options.behind });
      }
      if (argumentsText.includes('/git/trees/')) {
        if (options.incompleteTree) return response({ truncated: true, tree: [] });
        if (argumentsText.endsWith('/' + legacyTree)) {
          return response({ truncated: false, tree: [{ path: 'required-review-bots.json', type: 'blob', sha: 'e'.repeat(40) }] });
        }
        const tree = [
          ...(options.configuration !== undefined ? [{ path: '.peanut-gallery.json', type: 'blob', sha: 'd'.repeat(40) }] : []),
          ...(options.legacyPolicy ? [{ path: '.github', type: 'tree', sha: legacyTree }] : []),
        ];
        return response({ truncated: false, tree });
      }
      if (argumentsText.includes('/git/blobs/')) {
        const source = typeof options.configuration === 'string' ? options.configuration : JSON.stringify(options.configuration);
        return response({ encoding: 'base64', content: Buffer.from(source).toString('base64') });
      }
      if (argumentsText.includes('/check-runs?')) {
        assert.ok(argumentsText.includes(`/commits/${head}/check-runs?filter=all`));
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
        const tip = options.changedBase && metadataReads > 1 ? advancedBase :
          options.baseTip === undefined ? base : options.baseTip;
        pullRequest = {
          state: options.state ?? 'OPEN', isDraft: false, baseRefName: options.baseRefName ?? 'main',
          baseRef: tip === null ? null : { target: { oid: tip } },
          headRefOid: options.changedHead && metadataReads > 1 ? base : head,
          mergeable: options.mergeable ?? 'MERGEABLE', mergeStateStatus: 'CLEAN',
        };
      }
      const defaultBranchRef = { name: options.defaultBranch ?? 'main' };
      return response({ data: { repository: { pullRequest, defaultBranchRef } }, ...(options.graphError ? { errors: [{ message: 'partial' }] } : {}) });
    },
    (message) => reports.push(message),
  );
  return { code, commands, reports };
}

test('check mode never writes and merge mode matches the head that passed', () => {
  const dry = scenario();
  assert.equal(dry.code('--check'), 0);
  assert.ok(dry.commands.every(command => command[0] === 'api'));
  // With no review bots configured, the comment pages are never read.
  assert.ok(dry.commands.every(command => !command.join(' ').includes('comments(')));
  const live = scenario({ configuration: withBot });
  assert.equal(live.code(), 0);
  assert.deepEqual(live.commands.at(-2), ['pr', 'merge', '7', '--repo', repository, '--squash', '--match-head-commit', head]);
  assert.equal(live.commands.filter(command => command.includes('after=next')).length, 2);
});

test('a project chooses its base branch, merge method and required checks', () => {
  const develop = scenario({ baseRefName: 'develop', defaultBranch: 'develop', configuration: { merge: { method: 'rebase' } } });
  assert.equal(develop.code(), 0);
  assert.ok(develop.commands.at(-2)?.includes('--rebase'));
  assert.equal(scenario({ baseRefName: 'release', configuration: { baseBranch: 'release' } }).code('--check'), 0);
  const stacked = scenario({ baseRefName: 'feature' });
  assert.equal(stacked.code('--check'), 3);
  assert.match(stacked.reports.join('\n'), /targeting main/);
  const named = { merge: { requiredChecks: ['build'] } };
  assert.equal(scenario({ configuration: named, checks: [[check(1, 'success', 'completed', 'build'), check(2, 'failure', 'completed', 'optional')]] }).code('--check'), 0);
  const absent = scenario({ configuration: named });
  assert.equal(absent.code('--check'), 3);
  assert.match(absent.reports.join('\n'), /check-missing:build/);
  assert.equal(scenario({ configuration: { merge: { requiredChecks: [] } }, checks: [[]] }).code('--check'), 0);
});

test('every reported check must pass when none is named, and only the newest run of each counts', () => {
  assert.equal(scenario({ checks: [[check(1, 'failure')], [check()]] }).code('--check'), 0);
  assert.equal(scenario({ checks: [[check(1)], [check(2, null, 'in_progress')]] }).code('--check'), 3);
  assert.equal(scenario({ checks: [[check(1), check(2, 'skipped', 'completed', 'docs')]] }).code('--check'), 0);
  const other = scenario({ checks: [[check(1), check(2, 'failure', 'completed', 'lint')]] });
  assert.equal(other.code('--check'), 3);
  assert.match(other.reports.join('\n'), /check-not-successful:lint/);
});

const refusals: [string, Parameters<typeof scenario>[0], number, RegExp][] = [
  ['behind but CLEAN', { behind: 2 }, 3, /behind-base/],
  ['behind the live base tip', { baseTip: advancedBase }, 3, /behind-base/],
  ['missing live base ref', { baseTip: null }, 4, /base ref/],
  ['unresolved on page two', { laterThread: true }, 3, /unresolved-thread/],
  ['missing pagination cursor', { missingCursor: true }, 4, /cursor/],
  ['partial GraphQL response', { graphError: true }, 4, /GraphQL/],
  ['absent ancestry', { behind: null }, 4, /behind_by/],
  ['no CI', { checks: [[]] }, 3, /check-missing/],
  ['failure hidden by another provider', { checks: [[check(1, 'failure', 'completed', 'gate', 1), check(2, 'success', 'completed', 'gate', 2)]] }, 3, /check-not-successful:gate/],
  ['failure on newer CI', { checks: [[check(1)], [check(2, 'failure')]] }, 3, /check-not-successful:gate/],
  ['wrong head on newer review', { configuration: withBot, comments: [comment(), comment(marker(base))] }, 3, /bot-of-other-commit:example/],
  ['review in progress', { configuration: withBot, comments: [comment(marker(head, 'running'))] }, 3, /bot-not-completed:example/],
  ['malformed newer review', { configuration: withBot, comments: [comment(), comment('<!-- example-review:v1 broken')] }, 3, /bot-malformed:example/],
  ['spoofed review', { configuration: withBot, comments: [comment(marker(), 'someone-else')] }, 3, /bot-missing:example/],
  ['review from a person using the bot login', { configuration: withBot, comments: [comment(marker(), bot, 'User')] }, 3, /bot-missing:example/],
  ['conflicting pull request', { mergeable: 'CONFLICTING' }, 3, /mergeability/],
  ['unknown mergeability', { mergeable: 'UNKNOWN' }, 3, /mergeability/],
  ['closed pull request', { state: 'CLOSED' }, 3, /pull-request/],
  ['head moved before merge', { changedHead: true }, 3, /revision-changed/],
  ['base moved before merge', { changedBase: true }, 3, /revision-changed/],
  ['malformed configuration', { configuration: '{' }, 4, /not valid JSON/],
  ['misspelled configuration key', { configuration: { merge: { requiredBot: [] } } }, 4, /unknown key merge\.requiredBot/],
  ['two bots sharing one account', { configuration: { merge: { requiredBots: [reviewBot, { ...reviewBot, id: 'second' }] } } }, 4, /distinct publishing accounts/],
  ['an unmigrated bot policy file', { legacyPolicy: true }, 4, /required-review-bots\.json/],
  ['an incomplete base tree', { incompleteTree: true }, 4, /incomplete base tree/],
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

test('checks each configured bot independently', () => {
  const second: RequiredBot = {
    id: 'second', logins: ['second[bot]'], marker: '<!-- second-review:v1',
    receipt: { path: ['review'], status: 'status', revision: 'commit', completed: 'passed' },
  };
  const configuration = { merge: { requiredBots: [reviewBot, second] } };
  const receipt = (commit = head) => comment('<!-- second-review:v1 {"review":{"status":"passed","commit":"' + commit + '"}} -->', 'second');
  assert.equal(scenario({ configuration, comments: [comment(), receipt()] }).code('--check'), 0);
  const missing = scenario({ configuration });
  assert.equal(missing.code('--check'), 3);
  assert.match(missing.reports.join('\n'), /bot-missing:second/);
  const stale = scenario({ configuration, comments: [comment(), receipt(base)] });
  assert.equal(stale.code('--check'), 3);
  assert.match(stale.reports.join('\n'), /bot-of-other-commit:second[^\n]+Re-request second[^\n]+head/);
});

test('runs the CLI through a symlink and returns a usage error', () => {
  const directory = mkdtempSync(join(tmpdir(), 'peanut-gallery-guard-'));
  try {
    const linked = join(directory, 'merge-guard.ts');
    symlinkSync(mergeGuardScript, linked, 'file');
    const result = spawnSync(process.execPath, [linked, '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stdout, /^Usage:/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
