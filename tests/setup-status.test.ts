import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../plugin/skills/setup/scripts/status.ts', import.meta.url));
const base = 'a'.repeat(40);
const blob = 'c'.repeat(40);

test('setup status reports the configured models and reads merge policy at the observed base', t => {
  const folder = mkdtempSync(join(tmpdir(), 'peanut-gallery-status-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const log = join(folder, 'requests.jsonl');
  const bot = { id: 'example', logins: ['example[bot]'], marker: '<!-- example-review:v1',
    receipt: { path: ['review'], status: 'status', revision: 'commit', completed: 'passed' } };
  const roster = Buffer.from(JSON.stringify({ baseBranch: 'trunk', merge: { method: 'rebase', requiredChecks: ['build'], requiredBots: [bot] } })).toString('base64');
  writeFileSync(join(folder, 'gh'), `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(process.env.REQUESTS, JSON.stringify(args) + '\\n');
if (args[0] !== 'api' || args[1] !== '--hostname' || args[2] !== 'github.com') process.exit(2);
const responses = {
  '': { default_branch: 'trunk' },
  '/branches/trunk': { commit: { sha: '${base}' }, protected: true },
  '/git/trees/${base}': { truncated: false, tree: [{ path: '.peanut-gallery.json', type: 'blob', sha: '${blob}' }] },
  '/git/blobs/${blob}': { encoding: 'base64', content: '${roster}' },
  '/rules/branches/trunk?per_page=100': [[{ type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'build' }] } }]],
  '/branches/trunk/protection': { url: 'https://example.test', required_status_checks: { contexts: ['gate'], strict: true } },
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
      cwd: folder,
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

  const { configuration, leftovers, ...defaults } = run();
  assert.deepEqual(leftovers, { configurationFile: false, legacyBotsFile: false, codexReviewers: {
    current: { 'junior-engineer.toml': 'missing', 'stickler.toml': 'missing' }, retired: { 'visual-reviewer.toml': 'missing' } } });
  assert.deepEqual(defaults, {
    boundedModels: { claude: { model: 'haiku', effort: 'low' }, codex: { effort: 'low' } },
    merge: { state: 'no-github-repository-specified' },
  });
  assert.equal(configuration.merge.method, 'squash');
  assert.deepEqual(configuration.merge.requiredBots, []);
  assert.deepEqual(configuration.tracker.states, { backlog: 'Backlog', ready: 'Ready' });
  const { merge } = run('owner/project');
  assert.deepEqual(merge.branch.value, { name: 'trunk', base, protectedBranch: true });
  assert.deepEqual(merge.guard, { state: 'observed', value: { method: 'rebase', requiredChecks: ['build'], requiredBots: ['example'] } });
  assert.equal(merge.activeRules.value[0].parameters.required_status_checks[0].context, 'build');
  assert.deepEqual(merge.classicProtection.value.requiredStatusChecks, ['gate']);
  assert.deepEqual(run('owner/project', true).merge.guard, { state: 'unverified' });
  writeFileSync(join(folder, '.peanut-gallery.json'), JSON.stringify({ models: { codex: { model: 'example-model', effort: 'medium' } } }));
  assert.deepEqual(run().boundedModels.codex, { model: 'example-model', effort: 'medium' });
  writeFileSync(join(folder, '.peanut-gallery.json'), JSON.stringify({ mergee: {} }));
  const invalid = run();
  assert.equal(invalid.configuration.state, 'invalid');
  assert.match(invalid.configuration.error, /unknown key mergee/u);
  assert.deepEqual(invalid.boundedModels, { state: 'unverified' });
  for (const line of readFileSync(log, 'utf8').trim().split('\n')) {
    assert.deepEqual(JSON.parse(line).slice(0, 3), ['api', '--hostname', 'github.com']);
  }
});
