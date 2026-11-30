import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../plugin/skills/setup/scripts/install-reviewers.ts', import.meta.url));
const filenames = ['junior-engineer.toml', 'stickler.toml', 'visual-reviewer.toml'];

function fixture(t: { after: (callback: () => void) => void }) {
  const project = mkdtempSync(join(tmpdir(), 'peanut-gallery-reviewers-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '--quiet', project]).status, 0);
  const agents = join(project, '.codex', 'agents');
  function install(root = project) {
    return spawnSync(process.execPath, [installer, root], { encoding: 'utf8' });
  }
  return { project, agents, install };
}

test('fresh install and identical reinstall preserve the shipped reviewer definitions', t => {
  const { agents, install } = fixture(t);
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = install();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readdirSync(agents).sort(), filenames);
    for (const file of filenames) {
      const source = new URL('../plugin/skills/setup/reviewers/' + file, import.meta.url);
      assert.deepEqual(readFileSync(join(agents, file)), readFileSync(source));
    }
  }
});

test('a differing local definition stops the whole installation before writing', t => {
  const { agents, install } = fixture(t);
  mkdirSync(agents, { recursive: true });
  writeFileSync(join(agents, 'stickler.toml'), 'project-owned');
  const result = install();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stickler.toml/);
  assert.deepEqual(readdirSync(agents), ['stickler.toml']);
  assert.equal(readFileSync(join(agents, 'stickler.toml'), 'utf8'), 'project-owned');
});

test('missing-only installs gaps beside an override and reports what it preserved', t => {
  const { project, agents } = fixture(t);
  mkdirSync(agents, { recursive: true });
  const override = join(agents, 'stickler.toml');
  const original = 'name = "stickler"\ndescription = "Project review"\ndeveloper_instructions = "Check the exact contract."\n';
  writeFileSync(override, original, { mode: 0o600 });
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = spawnSync(process.execPath, [installer, '--json', '--missing-only', project], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const receipt = JSON.parse(result.stdout);
    assert.equal(receipt.exitCode, 0);
    assert.match(receipt.output, /Preserved project overrides: .*stickler\.toml/u);
    assert.deepEqual(readdirSync(agents).sort(), filenames);
    assert.equal(readFileSync(override, 'utf8'), original);
    assert.equal(statSync(override).mode & 0o777, 0o600);
    for (const file of ['junior-engineer.toml', 'visual-reviewer.toml']) {
      assert.deepEqual(readFileSync(join(agents, file)), readFileSync(new URL('../plugin/skills/setup/reviewers/' + file, import.meta.url)));
    }
  }
});

test('missing-only refuses a linked role file before filling any gaps', t => {
  const { project, agents } = fixture(t);
  mkdirSync(agents, { recursive: true });
  const outside = join(project, 'outside.toml');
  writeFileSync(outside, 'original');
  symlinkSync(outside, join(agents, 'stickler.toml'));
  const result = spawnSync(process.execPath, [installer, '--missing-only', project], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Expected a real file/u);
  assert.deepEqual(readdirSync(agents), ['stickler.toml']);
  assert.equal(readFileSync(outside, 'utf8'), 'original');
});

test('a subdirectory is refused and cannot receive shadow project settings', t => {
  const { project, install } = fixture(t);
  const child = join(project, 'application');
  mkdirSync(child);
  assert.equal(install(child).status, 1);
  assert.deepEqual(readdirSync(child), []);
});

test('a linked agent directory cannot redirect setup outside the project', t => {
  const { project, agents, install } = fixture(t);
  const outside = mkdtempSync(join(tmpdir(), 'peanut-gallery-outside-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  mkdirSync(join(project, '.codex'));
  symlinkSync(outside, agents, 'dir');
  assert.equal(install().status, 1);
  assert.deepEqual(readdirSync(outside), []);
});

test('structured receipt matches the process exit and identifies a protected definition', t => {
  const { project, agents } = fixture(t);
  for (const blocked of [false, true]) {
    if (blocked) writeFileSync(join(agents, 'stickler.toml'), 'project-owned');
    const result = spawnSync(process.execPath, [installer, '--json', project], { encoding: 'utf8' });
    const record = JSON.parse(result.stdout);
    assert.equal(result.status, blocked ? 1 : 0);
    assert.equal(record.exitCode, result.status);
    assert.match(record.output, blocked ? /Preserved existing definition.*stickler.toml/ : /Verified three project reviewers/);
    if (blocked) assert.equal(readFileSync(join(agents, 'stickler.toml'), 'utf8'), 'project-owned');
  }
});
