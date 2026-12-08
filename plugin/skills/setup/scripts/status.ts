import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { loadBaseConfiguration } from '../../delivery/scripts/merge-guard.ts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfiguration, projectRoot } from './project-configuration.ts';
import { reviewerStates } from './reviewer-definitions.ts';

const [repository, ...extra] = process.argv.slice(2);
if (extra.length || (repository !== undefined && !/^[\w-]+\/[\w.-]+$/u.test(repository))) {
  console.error('Usage: node status.ts [github-owner/repository]');
  process.exit(2);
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

function mergeRequirements(repository: string, configuredBranch: string | undefined) {
  const route = 'repos/' + repository;
  const branch = observe(() => {
    const name: unknown = configuredBranch ?? read([route])?.default_branch;
    assert.ok(typeof name === 'string' && name);
    const result = read([route + '/branches/' + encodeURIComponent(name)]);
    const base: unknown = result?.commit?.sha;
    const protectedBranch: unknown = result?.protected;
    assert.ok(typeof base === 'string' && /^[a-f0-9]{40}$/u.test(base));
    assert.equal(typeof protectedBranch, 'boolean');
    return { name, base, protectedBranch };
  });
  if (branch.state !== 'observed') {
    return { repository, branch, guard: { state: 'unverified' }, activeRules: { state: 'unverified' }, classicProtection: { state: 'unverified' } };
  }
  const { name, base, protectedBranch } = branch.value;
  // What the bundled merge guard will require, read from the base commit as the guard reads it.
  const guard = observe(() => {
    const { merge } = loadBaseConfiguration(args => github(args.slice(1)), repository, base);
    return { method: merge.method, requiredChecks: merge.requiredChecks ?? 'every check on the head',
      requiredBots: merge.requiredBots.map(bot => bot.id) };
  });
  const activeRules = observe(() => {
    const pages = read(['--paginate', '--slurp', route + '/rules/branches/' + encodeURIComponent(name) + '?per_page=100']);
    assert.ok(Array.isArray(pages) && pages.length && pages.every(Array.isArray));
    return pages.flat().map(rule => {
      assert.ok(typeof rule?.type === 'string');
      return { type: rule.type, parameters: rule.parameters };
    });
  });
  const classicProtection = protectedBranch === false
    ? { state: 'not-protected' }
    : observe(() => {
        const protection = read([route + '/branches/' + encodeURIComponent(name) + '/protection']);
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
  return { repository, branch, guard, activeRules, classicProtection };
}

// The local checkout supplies the model settings; a malformed file is reported, not guessed around.
let invalid: string | undefined;
const local = observe(() => {
  try { return loadConfiguration(projectRoot()); }
  catch (error) { invalid = error instanceof Error ? error.message : String(error); throw error; }
});
// What an earlier version left in this checkout, for the setup skill's upgrade mode. Read from files only.
const leftovers = observe(() => {
  const root = projectRoot();
  return {
    configurationFile: existsSync(join(root, '.peanut-gallery.json')),
    legacyBotsFile: existsSync(join(root, '.github', 'required-review-bots.json')),
    codexReviewers: reviewerStates(root),
  };
});
console.log(JSON.stringify({
  leftovers: leftovers.state === 'observed' ? leftovers.value : { state: 'unverified' },
  configuration: local.state === 'observed' ? local.value : { state: 'invalid', error: invalid },
  boundedModels: local.state === 'observed' ? local.value.models : { state: 'unverified' },
  merge: repository
    ? mergeRequirements(repository, local.state === 'observed' ? local.value.baseBranch : undefined)
    : { state: 'no-github-repository-specified' },
}, null, 2));
