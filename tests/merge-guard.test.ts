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
const { DEFAULT_REQUIRED_BOTS, runMergeGuard } = mergeGuardModule;

const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const advancedBase = 'c'.repeat(40);
const repository = 'example/project';
const bot = 'chatgpt-codex-connector';
const marker = (commit = head, status = 'completed') =>
  `<!-- codex-review-state:v1 {"code_review":{"commit_sha":"${commit}","status":"${status}"}} -->`;
const comment = (body = marker(), login = bot, __typename = "Bot") => ({ author: { login, __typename }, body });
const check = (id = 2, conclusion: string | null = 'success', status = 'completed') =>
  ({ id, name: 'gate', head_sha: head, status, conclusion, app: { slug: 'github-actions' } });

function scenario(options: {
  behind?: number | null;
  laterThread?: boolean;
  missingCursor?: boolean;
  changedHead?: boolean;
  changedBase?: boolean;
  mainTip?: string | null;
  graphError?: boolean;
  checks?: ReturnType<typeof check>[][];
  comments?: ReturnType<typeof comment>[];
  state?: string;
  mergeable?: string;
  failMerge?: boolean;
  queued?: boolean;
  requiredBots?: readonly RequiredBot[];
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
        if (argumentsText.endsWith('/' + base)) {
          const tree = options.requiredBots ? [{ path: '.github', type: 'tree', sha: advancedBase }] : [];
          return response({ truncated: false, tree });
        }
        assert.ok(argumentsText.endsWith('/' + advancedBase));
        return response({ truncated: false, tree: [{ path: 'required-review-bots.json', type: 'blob', sha: 'd'.repeat(40) }] });
      }
      if (argumentsText.includes('/git/blobs/')) {
        const policy = Buffer.from(JSON.stringify({ requiredBots: options.requiredBots })).toString('base64');
        return response({ encoding: 'base64', content: policy });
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
          baseRefOid: base,
          headRefOid: options.changedHead && metadataReads > 1 ? base : head,
          mergeable: options.mergeable ?? 'MERGEABLE', mergeStateStatus: 'CLEAN',
        };
      }
      const mainTip = options.changedBase && metadataReads > 1 ? advancedBase :
        options.mainTip === undefined ? base : options.mainTip;
      const ref = !argumentsText.includes('ref(qualifiedName:"refs/heads/main")') ? undefined :
        mainTip === null ? null : { target: { oid: mainTip } };
      return response({ data: { repository: { pullRequest, ref } }, ...(options.graphError ? { errors: [{ message: 'partial' }] } : {}) });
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
  ['behind live main with an unchanged pull request base', { mainTip: advancedBase }, 3, /behind-base/],
  ['missing live main ref', { mainTip: null }, 4, /main ref/],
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

test('checks each additional roster bot independently and paginates its receipt', () => {
  const reviewer: RequiredBot = {
    id: 'stickler',
    logins: ['stickler[bot]'],
    marker: '<!-- stickler-review:v1',
    receipt: { path: ['review'], status: 'status', revision: 'commit', completed: 'passed' },
  };
  const accepted = scenario({
    requiredBots: [...DEFAULT_REQUIRED_BOTS, reviewer],
    comments: [comment(), comment('<!-- stickler-review:v1 {"review":{"status":"passed","commit":"' + head + '"}} -->', 'stickler')],
  });
  assert.equal(accepted.code('--check'), 0);
  const impersonator = scenario({requiredBots: [...DEFAULT_REQUIRED_BOTS, reviewer],
    comments: [comment(), comment('<!-- stickler-review:v1 {"review":{"status":"passed","commit":"' + head + '"}} -->','stickler','User')]});
  assert.equal(impersonator.code('--check'), 3);
  const missing = scenario({ requiredBots: [...DEFAULT_REQUIRED_BOTS, reviewer] });
  assert.equal(missing.code('--check'), 3);
  assert.match(missing.reports.join('\n'), /bot-missing:stickler/);
  const stale = scenario({
    requiredBots: [...DEFAULT_REQUIRED_BOTS, reviewer],
    comments: [comment(), comment('<!-- stickler-review:v1 {"review":{"status":"passed","commit":"' + base + '"}} -->', 'stickler')],
  });
  assert.equal(stale.code('--check'), 3);
  assert.match(stale.reports.join('\n'), /bot-of-other-commit:stickler[^\n]+Re-request stickler[^\n]+head/);
  const malformed = scenario({
    requiredBots: [...DEFAULT_REQUIRED_BOTS, reviewer],
    comments: [comment(), comment('<!-- stickler-review:v1 broken -->', 'stickler')],
  });
  assert.equal(malformed.code('--check'), 3);
  assert.match(malformed.reports.join('\n'), /bot-malformed:stickler/);
});

test('an incomplete tree cannot select the default bot policy', () => {
  const attempt = scenario({ incompleteTree: true });
  assert.equal(attempt.code('--merge'), 4);
  assert.match(attempt.reports.join('\n'), /incomplete base tree/);
  assert.ok(attempt.commands.every(args => args[0] !== 'pr'));
});

test('cannot weaken or empty the required roster', () => {
  const weakened = scenario({ requiredBots: [{ ...DEFAULT_REQUIRED_BOTS[0], logins: ['attacker'] }] });
  assert.equal(weakened.code('--check'), 4);
  assert.match(weakened.reports.join('\n'), /cannot weaken/);
  const alias = scenario({ requiredBots: [...DEFAULT_REQUIRED_BOTS, { ...DEFAULT_REQUIRED_BOTS[0], id: 'second' }] });
  assert.equal(alias.code('--check'), 4);
  assert.match(alias.reports.join('\n'), /distinct publishing accounts/);
  const empty = scenario({ requiredBots: [] });
  assert.equal(empty.code('--check'), 4);
  assert.match(empty.reports.join('\n'), /cannot be empty/);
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
