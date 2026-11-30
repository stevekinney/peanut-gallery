import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_REQUIRED_BOTS } from '../plugin/skills/delivery/scripts/merge-guard.ts';

const script = fileURLToPath(new URL('../plugin/skills/setup/scripts/status.ts', import.meta.url));
const base = 'a'.repeat(40);
const directory = 'b'.repeat(40);
const blob = 'c'.repeat(40);

test('setup status reports bounded native models and reads merge policy at the observed base', t => {
  const folder = mkdtempSync(join(tmpdir(), 'peanut-gallery-status-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const log = join(folder, 'requests.jsonl');
  const additionalBot = { ...DEFAULT_REQUIRED_BOTS[0], id: 'additional', logins: ['additional[bot]'] };
  const roster = Buffer.from(JSON.stringify({ requiredBots: [...DEFAULT_REQUIRED_BOTS, additionalBot] })).toString('base64');
  writeFileSync(join(folder, 'gh'), `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(process.env.REQUESTS, JSON.stringify(args) + '\\n');
if (args[0] !== 'api' || args[1] !== '--hostname' || args[2] !== 'github.com') process.exit(2);
const responses = {
  '/branches/main': { commit: { sha: '${base}' }, protected: true },
  '/git/trees/${base}': { truncated: false, tree: [{ path: '.github', type: 'tree', sha: '${directory}' }] },
  '/git/trees/${directory}': { truncated: false, tree: [{ path: 'required-review-bots.json', type: 'blob', sha: '${blob}' }] },
  '/git/blobs/${blob}': { encoding: 'base64', content: '${roster}' },
  '/rules/branches/main?per_page=100': [[{ type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'build' }] } }]],
  '/branches/main/protection': { url: 'https://example.test', required_status_checks: { contexts: ['gate'], strict: true } },
};
const route = args.at(-1).replace(/^repos\\/owner\\/project/u, '');
if (!(route in responses) || (process.env.UNAVAILABLE && route === '/git/blobs/${blob}')) {
  console.error('provider diagnostic fixture-secret');
  process.exit(1);
}
console.log(JSON.stringify(responses[route]));
`, { mode: 0o700 });

  function run(argument?: string, unavailable?: boolean) {
    const result = spawnSync(process.execPath, [script, ...(argument ? [argument] : [])], {
      env: {
        PATH: dirname(process.execPath) + delimiter + folder + delimiter + process.env.PATH,
        REQUESTS: log, TYPESAFE_API_KEY: 'fixture-secret', OPENROUTER_API_KEY: '  ',
        ...(unavailable ? { UNAVAILABLE: '1' } : {}),
      },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.doesNotMatch(result.stdout, /fixture-secret/u);
    return JSON.parse(result.stdout);
  }

  assert.deepEqual(run(), {
    boundedModels: {
        claude: { provider: 'haiku', model: 'claude-haiku-5-5', effort: 'low' },
        codex: { provider: 'luna', model: 'gpt-6-luna', effort: 'low' },
      },
    merge: { state: 'no-github-repository-specified' },
  });
  const { merge } = run('owner/project');
  assert.deepEqual(merge.branch.value, { base, protectedBranch: true });
  assert.deepEqual(merge.bots, { state: 'observed', value: ['codex', 'additional'] });
  assert.equal(merge.activeRules.value[0].parameters.required_status_checks[0].context, 'build');
  assert.deepEqual(merge.classicProtection.value.requiredStatusChecks, ['gate']);
  assert.deepEqual(run('owner/project', true).merge.bots, { state: 'unverified' });
  for (const line of readFileSync(log, 'utf8').trim().split('\n')) {
    assert.deepEqual(JSON.parse(line).slice(0, 3), ['api', '--hostname', 'github.com']);
  }
});
