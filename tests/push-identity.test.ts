import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { delimiter, join, resolve } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const plugin = resolve(process.env.PEANUT_GALLERY_PLUGIN_ROOT ?? 'plugin');
const script = resolve(plugin, 'skills/delivery/scripts/check-push-identity.ts');
const { checkIdentity } = await import(pathToFileURL(script).href);

async function probe(overrides: { cli?: string; git?: string; url?: string; extraHeader?: boolean; missing?: boolean;
  expected?: string; push?: string; greeting?: string; signedOut?: boolean } = {}) {
  const calls: string[] = [];
  const actor = overrides.cli ?? 'human';
  const status = await checkIdentity((program: string, args: string[], input?: string) => {
    calls.push(program + ' ' + args.join(' '));
    if (args[0] === 'remote') return { status: 0, stdout: overrides.url ?? 'https://github.com/example/project.git\n' };
    if (args[0] === 'config') return overrides.extraHeader ? { status: 0, stdout: 'private-header' } : { status: 1, stdout: '' };
    if (program === 'ssh') return { status: 1, stdout: '', stderr: overrides.greeting ?? 'Hi ' + (overrides.git ?? actor) + '! You\'ve successfully authenticated.' };
    if (program === 'gh' && args.includes('user')) return overrides.signedOut ? { status: 1, stdout: '' } : { status: 0, stdout: actor };
    if (program === 'gh') {
      assert.ok(args.includes('repos/example/project'));
      return { status: 0, stdout: overrides.push ?? 'true' };
    }
    assert.deepEqual(args, ['credential', 'fill']);
    assert.match(input ?? '', /^url=https:\/\/github\.com\/example\/project(\.git)?\n\n$/);
    return { status: 0, stdout: overrides.missing ? '' : 'username=test\npassword=test-token\n' };
  }, async (user: string, password: string) => {
    assert.equal(user, 'test'); assert.equal(password, 'test-token');
    return overrides.git ?? actor;
  }, overrides.expected);
  return { ...status, calls };
}

test('derives the repository and account from the checkout and accepts matching identities', async () => {
  const https = await probe();
  assert.equal(https.code, 0, https.message);
  assert.match(https.message, /human.*example\/project/);
  for (const url of ['https://github.com/example/project', 'git@github.com:example/project.git', 'ssh://git@github.com/example/project.git']) {
    assert.equal((await probe({ url })).code, 0, url);
  }
  assert.equal((await probe({ expected: 'Human' })).code, 0);
});

test('refuses a mismatch or anything it cannot establish, without leaking credentials', async () => {
  for (const override of [{ git: 'outsider' }, { expected: 'someone-else' }, { push: 'false' }, { signedOut: true },
    { url: 'https://gitlab.com/example/project.git' }, { url: '' }, { extraHeader: true }, { missing: true },
    { url: 'git@github.com:example/project.git', git: 'outsider' },
    { url: 'git@github.com:example/project.git', greeting: 'Permission denied (publickey).' },
    { url: 'git@github.com:example/project.git', greeting: 'Hi example/project! You\'ve successfully authenticated.' },
    { url: 'https://github.com/example/project.git\nhttps://github.com/other/project.git' }]) {
    const result = await probe(override);
    assert.equal(result.code, 3, JSON.stringify(override) + ' ' + result.message);
    assert.doesNotMatch(result.message, /test-token|private-header/);
    assert.ok(result.calls.every((call: string) => !call.startsWith('git push ') && !call.includes('test-token')));
  }
  assert.equal((await probe({ expected: 'not a login' })).code, 2);
});

test('the command needs no arguments or environment beyond the checkout and its tools', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'peanut-identity-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env: Record<string, string | undefined> = {
    PATH: cwd + delimiter + process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', TEST_ACTOR: 'human',
  };
  function git(...args: string[]) {
    assert.equal(spawnSync('git', args, { cwd, env }).status, 0);
  }
  const run = (...flags: string[]) => spawnSync(process.execPath, ['--import', pathToFileURL(fixture).href, script, ...flags], { cwd, env, encoding: 'utf8' });
  writeFileSync(join(cwd, 'gh'), '#!/bin/sh\ncase "$*" in *repos/*) echo true;; *) echo "$TEST_ACTOR";; esac\n', { mode: 0o755 });
  const fixture = join(cwd, 'provider.mjs');
  writeFileSync(fixture, [
    'globalThis.fetch = async (url, options) => {',
    '  if (url !== "https://api.github.com/user" || options.redirect !== "error") throw Error();',
    '  const username = Buffer.from(options.headers.Authorization.slice(6), "base64").toString().split(":")[0];',
    '  return Response.json({login: username === "fixture" ? "human" : username});',
    '};',
  ].join('\n'));
  git('init', '--quiet');
  assert.equal(run().status, 3); // No origin yet.
  git('remote', 'add', 'origin', 'https://github.com/example/project.git');
  git('config', 'credential.helper', '!f() { echo username=fixture; echo password=fixture; }; f');
  const allowed = run();
  assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
  assert.equal(run('--login', 'human').status, 0);
  assert.equal(run('--login', 'other').status, 3);
  assert.equal(run('--unknown').status, 2);
  git('config', 'credential.helper', '!f() { echo username=other; echo password=fixture; }; f');
  const mismatch = run();
  assert.equal(mismatch.status, 3);
  assert.match(mismatch.stdout, /push as other .* signed in as human/);
  env.TEST_ACTOR = 'other';
  assert.equal(run().status, 0);
});
