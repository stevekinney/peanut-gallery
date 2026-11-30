import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { loadRequiredBots } from '../../delivery/scripts/merge-guard.ts';

const [repository, ...extra] = process.argv.slice(2);
if (extra.length || (repository !== undefined && !/^[\w-]+\/[\w.-]+$/u.test(repository))) {
  console.error('Usage: node status.ts [github-owner/repository]');
  process.exit(2);
}

function configured(name: string) {
  return Boolean(process.env[name]?.trim());
}

function github(args: string[]) {
  const { status, stdout, stderr } = spawnSync('gh', ['api', '--hostname', 'github.com', ...args], {
    encoding: 'utf8', timeout: 15_000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { status, stdout: stdout ?? '', stderr: stderr ?? '' };
}

function read(args: string[]) {
  const response = github(args);
  assert.equal(response.status, 0);
  return JSON.parse(response.stdout);
}

function observe<T>(check: () => T) {
  try {
    return { state: 'observed', value: check() } as const;
  } catch {
    return { state: 'unverified' } as const;
  }
}

function mergeRequirements(repository: string) {
  const route = 'repos/' + repository;
  const branch = observe(() => {
    const result = read([route + '/branches/main']);
    const base: unknown = result?.commit?.sha;
    const protectedBranch: unknown = result?.protected;
    assert.ok(typeof base === 'string' && /^[a-f0-9]{40}$/u.test(base));
    assert.equal(typeof protectedBranch, 'boolean');
    return { base, protectedBranch };
  });
  const bots = branch.state === 'observed'
    ? observe(() => loadRequiredBots(args => github(args.slice(1)), repository, branch.value.base).map(bot => bot.id))
    : { state: 'unverified' };
  const activeRules = observe(() => {
    const pages = read(['--paginate', '--slurp', route + '/rules/branches/main?per_page=100']);
    assert.ok(Array.isArray(pages) && pages.length && pages.every(Array.isArray));
    return pages.flat().map(rule => {
      assert.ok(typeof rule?.type === 'string');
      return { type: rule.type, parameters: rule.parameters };
    });
  });
  const classicProtection = branch.state === 'observed' && branch.value.protectedBranch === false
    ? { state: 'not-protected' }
    : observe(() => {
        const protection = read([route + '/branches/main/protection']);
        assert.ok(typeof protection?.url === 'string');
        return {
          requiredStatusChecks: protection.required_status_checks?.checks ?? protection.required_status_checks?.contexts ?? [],
          requiresCurrentBase: protection.required_status_checks?.strict ?? false,
          requiredApprovals: protection.required_pull_request_reviews?.required_approving_review_count ?? 0,
          requiresCodeOwnerReview: protection.required_pull_request_reviews?.require_code_owner_reviews ?? false,
          dismissesStaleApprovals: protection.required_pull_request_reviews?.dismiss_stale_reviews ?? false,
          requiresLastPushApproval: protection.required_pull_request_reviews?.require_last_push_approval ?? false,
          requiresResolvedConversations: protection.required_conversation_resolution?.enabled ?? false,
        };
      });
  return { repository, branch, bots, activeRules, classicProtection };
}

console.log(JSON.stringify({
  providers: {
    jev: configured('TYPESAFE_API_KEY'),
    openRouter: configured('OPENROUTER_API_KEY'),
    raindrop: configured('RAINDROP_WRITE_KEY') && configured('RAINDROP_USER_ID'),
  },
  merge: repository ? mergeRequirements(repository) : { state: 'no-github-repository-specified' },
}, null, 2));
