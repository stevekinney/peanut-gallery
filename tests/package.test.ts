import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
const plugin = join(repository, 'plugin');
const skills = ['codex', 'delivery', 'design', 'interface-evidence', 'migrations', 'planning', 'retrospective', 'setup'];
const proposed = new Set(['setup', 'migrations', 'interface-evidence', 'codex']);

function json(file: string) {
  return JSON.parse(readFileSync(join(repository, file), 'utf8'));
}

test('both catalogs locate the same versioned installable package', () => {
  const claude = json('tests/marketplace/.claude-plugin/marketplace.json');
  const codex = json('tests/marketplace/.agents/plugins/marketplace.json');
  const version = json('package.json').version;
  for (const catalog of ['.claude-plugin/marketplace.json', '.agents/plugins/marketplace.json']) {
    assert.equal(existsSync(join(repository, catalog)), false, 'Public installs use the shared marketplace');
  }
  for (const catalog of [claude, codex]) {
    assert.equal(catalog.name, 'lostgradient');
    assert.equal(catalog.plugins.length, 1);
    assert.equal(catalog.plugins[0].name, 'peanut-gallery');
  }
  for (const location of [claude.plugins[0].source, codex.plugins[0].source.path]) {
    assert.equal(location, './plugin');
  }
  for (const host of ['claude', 'codex']) {
    const manifest = json('plugin/.' + host + '-plugin/plugin.json');
    assert.equal(manifest.name, 'peanut-gallery');
    assert.equal(manifest.version, version);
    assert.equal(manifest.hooks, undefined);
  }
  assert.equal(json('plugin/.codex-plugin/plugin.json').skills, './skills/');
  for (const location of ['hooks', 'hooks.json', '.mcp.json']) assert.equal(existsSync(join(plugin, location)), false);
});

test('each skill includes its workflow contract and bundled references resolve inside the package', () => {
  const root = join(plugin, 'skills');
  assert.deepEqual(readdirSync(root).sort(), skills);
  for (const skill of skills) {
    const body = readFileSync(join(root, skill, 'SKILL.md'), 'utf8');
    assert.match(body, new RegExp('^---\\nname: ' + skill + '\\ndescription: .+\\n---'));
    for (const section of ['Trigger', 'Inputs', 'Procedure', 'Output', 'Verification', 'Stop']) {
      assert.match(body, new RegExp('^## ' + section + '$', 'm'), skill + ' missing ' + section);
    }
    if (proposed.has(skill)) assert.match(body, /proposed[\s\S]{0,40}untested/i);
  }
  for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!path.endsWith('.md')) continue;
    const file = join(root, path);
    for (const [, href] of readFileSync(file, 'utf8').matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const target = href.split('#')[0];
      if (!target || /^https?:\/\//.test(target)) continue;
      const resolved = realpathSync(resolve(dirname(file), target));
      assert.ok(!relative(plugin, resolved).startsWith('..'), path + ' links outside the package');
    }
  }
});
