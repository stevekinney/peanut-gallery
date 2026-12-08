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
  expected?: string; push?: string; greeting?: string; signedOut?: boolean; sshCommand?: string;
  environment?: Record<string, string | undefined>; netrc?: string[]; wrapped?: string } = {}) {
  const calls: string[] = [];
  const actor = overrides.cli ?? 'human';
  const status = await checkIdentity((program: string, args: string[], input?: string) => {
    calls.push(program + ' ' + args.join(' '));
    if (args[0] === 'remote') return { status: 0, stdout: overrides.url ?? 'https://github.com/example/project.git\n' };
    if (args[0] === 'config' && args.includes('core.sshCommand')) {
      return overrides.sshCommand ? { status: 0, stdout: overrides.sshCommand + '\n' } : { status: 1, stdout: '' };
    }
    if (program !== 'ssh' && args.includes('git@github.com')) {
      return { status: 1, stdout: '', stderr: 'Hi ' + (overrides.wrapped ?? actor) + '! You\'ve successfully authenticated.' };
    }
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
  }, overrides.expected, overrides.environment ?? {}, overrides.netrc ?? []);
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

test('probes SSH with the command Git would run, in Git\'s order of precedence', async () => {
  const url = 'git@github.com:example/project.git';
  const sshArguments = '-T -o BatchMode=yes -o ConnectTimeout=10 git@github.com';
  const cases = [
    { overrides: { sshCommand: 'ssh -i ~/.ssh/other' }, call: 'sh -c ssh -i ~/.ssh/other "$@" ssh ' + sshArguments },
    { overrides: { environment: { GIT_SSH_COMMAND: 'ssh -i ~/.ssh/work', GIT_SSH: '/opt/wrapper' }, sshCommand: 'ssh -i ~/.ssh/other' },
      call: 'sh -c ssh -i ~/.ssh/work "$@" ssh ' + sshArguments },
    { overrides: { environment: { GIT_SSH: '/opt/wrapper' } }, call: '/opt/wrapper ' + sshArguments },
  ];
  for (const { overrides, call } of cases) {
    // The default key belongs to the expected account; the configured command authenticates as someone else.
    const result = await probe({ url, expected: 'human', wrapped: 'outsider', ...overrides });
    assert.equal(result.code, 3, call + ' ' + result.message);
    assert.match(result.message, /push as outsider/);
    assert.ok(result.calls.includes(call), result.calls.join('\n'));
    assert.ok(result.calls.every((made: string) => !made.startsWith('ssh ')));
    assert.equal((await probe({ url, wrapped: 'human', ...overrides })).code, 0);
  }
});

test('refuses an HTTPS push when a netrc entry applies to github.com', async () => {
  for (const netrc of ['machine github.com login outsider password secret-value', 'machine example.com login a password b\ndefault login outsider password secret-value']) {
    const result = await probe({ netrc: [netrc] });
    assert.equal(result.code, 3, netrc);
    assert.match(result.message, /netrc/);
    assert.doesNotMatch(result.message, /secret-value/);
    assert.ok(result.calls.every((call: string) => !call.includes('credential')));
    assert.equal((await probe({ netrc: [netrc], url: 'git@github.com:example/project.git' })).code, 0);
  }
  assert.equal((await probe({ netrc: ['', 'machine example.com login a password b'] })).code, 0);
});
