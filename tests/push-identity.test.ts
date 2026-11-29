import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { delimiter, join, resolve } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const plugin = resolve(process.env.PEANUT_GALLERY_PLUGIN_ROOT ?? 'plugin');
const { checkIdentity } = await import(pathToFileURL(resolve(plugin, 'skills/delivery/scripts/check-push-identity.ts')).href);

async function probe(overrides: { cli?: string; git?: string; url?: string; extraHeader?: boolean; missing?: boolean;
  owner?: string; expectedRepository?: string } = {}) {
  const calls: string[] = [];
  const owner = overrides.owner ?? 'human';
  const actor = overrides.cli ?? owner;
  const status = await checkIdentity('example/project', {
    owner,
    repository: overrides.expectedRepository ?? 'example/project',
  }, (program: string, args: string[], input?: string) => {
    calls.push(program + ' ' + args.join(' '));
    if (args[0] === 'remote') return { status: 0, stdout: overrides.url ?? 'https://github.com/example/project.git\n' };
    if (args[0] === 'config') return overrides.extraHeader ? { status: 0, stdout: 'private-header' } : { status: 1, stdout: '' };
    if (program === 'gh') return { status: 0, stdout: actor };
    assert.deepEqual(args, ['credential', 'fill']);
    assert.equal(input, 'url=https://github.com/example/project.git\n\n');
    return { status: 0, stdout: overrides.missing ? '' : 'username=test\npassword=test-token\n' };
  }, async (user: string, password: string) => {
    assert.equal(user, 'test'); assert.equal(password, 'test-token');
    return overrides.git ?? actor;
  });
  return { ...status, calls };
}

test('verifies both credentials against the trusted repository and one approved actor', async () => {
  assert.equal((await probe()).code, 0);
  assert.equal((await probe({ owner: 'example' })).code, 0);
  for (const override of [{ cli: 'outsider' }, { git: 'outsider' }, { owner: '' },
    { expectedRepository: 'other/project' }, { url: 'https://github.com/other/project.git' },
    { url: 'git@github.com:example/project.git' }, { extraHeader: true }, { missing: true },
    { url: 'https://github.com/example/project.git\nhttps://github.com/other/project.git' }]) {
    const result = await probe(override);
    assert.notEqual(result.code, 0, JSON.stringify(override));
    assert.doesNotMatch(result.message, /test-token|private-header/);
    assert.ok(result.calls.every((call: string) => !call.startsWith('git push ') && !call.includes('test-token')));
  }
});

test('installed executable refuses a missing launcher policy before consulting credentials', () => {
  const result = spawnSync(process.execPath, [resolve(plugin, 'skills/delivery/scripts/check-push-identity.ts'), 'example/project'], {
    encoding: 'utf8', env: { PATH: '', HOME: '/dev/null' },
  });
  assert.equal(result.status, 3);
  assert.match(result.stdout, /launch environment/);
});

test('actual Git resolves the push URL and credential helper used by the installed command', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'peanut-identity-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env: Record<string, string | undefined> = {
    PATH: cwd + delimiter + process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', PEANUT_GALLERY_PUSH_REPOSITORY: 'example/project',
    PEANUT_GALLERY_MACHINE_LOGIN: 'example-worker', PEANUT_GALLERY_OWNER_LOGIN: 'human', TEST_ACTOR: 'example-worker',
  };
  function git(...args: string[]) {
    assert.equal(spawnSync('git', args, { cwd, env }).status, 0);
  }
  git('init', '--quiet');
  git('remote', 'add', 'origin', 'https://github.com/example/project.git');
  git('config', 'credential.helper', '!f() { echo username=fixture; echo password=fixture; }; f');
  writeFileSync(join(cwd, 'gh'), '#!/bin/sh\necho "$TEST_ACTOR"\n', { mode: 0o755 });
  const fixture = join(cwd, 'provider.mjs');
  writeFileSync(fixture, [
    'globalThis.fetch = async (url, options) => {',
    '  if (url !== "https://api.github.com/user" || options.redirect !== "error") throw Error();',
    '  const username = Buffer.from(options.headers.Authorization.slice(6), "base64").toString().split(":")[0];',
    '  return Response.json({login: username === "fixture" ? (process.env.TEST_ACTOR ?? "example-worker") : username});',
    '};',
  ].join('\n'));
  const args = ['--import', pathToFileURL(fixture).href, resolve(plugin, 'skills/delivery/scripts/check-push-identity.ts'), 'example/project'];
  const run = () => spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8' });
  assert.equal(run().status, 3); // A previous machine-login setting cannot authorize another actor.
  env.TEST_ACTOR = 'human';
  const allowed = run();
  assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
  git('config', 'credential.helper', '!f() { echo username=other; echo password=fixture; }; f');
  assert.equal(run().status, 3);
  writeFileSync(join(cwd, '.netrc'), '');
  assert.match(run().stderr, /netrc/);
  rmSync(join(cwd, '.netrc'));
  git('remote', 'set-url', '--push', 'origin', 'https://github.com/other/project.git');
  assert.equal(run().status, 3);
  git('remote', 'set-url', '--push', 'origin', 'https://github.com/example/project.git');
  delete env.PEANUT_GALLERY_MACHINE_LOGIN;
  env.TEST_ACTOR = 'human';
  writeFileSync(join(cwd, 'gh'), '#!/bin/sh\necho "$TEST_ACTOR"\n', { mode: 0o755 });
  git('config', 'credential.helper', '!f() { echo username=fixture; echo password=fixture; }; f');
  assert.equal(run().status, 0);
});
