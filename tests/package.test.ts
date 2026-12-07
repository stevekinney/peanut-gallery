import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
const plugin = join(repository, 'plugin');
const skills = ['delivery', 'design', 'interface-evidence', 'migrations', 'planning', 'retrospective', 'review', 'second-opinion', 'setup'];
const personInvokedOnly = new Set(['delivery', 'setup']);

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
    assert.equal(catalog.name, 'stevekinney');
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
    assert.match(body, new RegExp('^---\\nname: ' + skill + '\\ndescription: .+\\n'));
    const frontmatter = body.slice(0, body.indexOf('\n---', 4));
    assert.equal(/^disable-model-invocation: true$/m.test(frontmatter), personInvokedOnly.has(skill), skill + ' invocation control');
    assert.doesNotMatch(body, /proposed and untested|^## Replay case$|command ls/m, skill + ' carries research boilerplate');
    for (const section of ['Trigger', 'Inputs', 'Procedure', 'Output', 'Verification', 'Stop']) {
      assert.match(body, new RegExp('^## ' + section + '$', 'm'), skill + ' missing ' + section);
    }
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

test('root-anchored draft ignores leave every bundled file visible to Git', () => {
  const bundled = readdirSync(plugin, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(repository, join(entry.parentPath, entry.name)))
    // Local eval reports are written beside the cases and are deliberately ignored.
    .filter(path => !path.startsWith(join('plugin', 'evals', 'results')));
  assert.ok(bundled.length > 0, 'There are no bundled files to inspect');
  const ignore = (...paths: string[]) =>
    spawnSync('git', ['check-ignore', '--no-index', '--', ...paths], { cwd: repository, encoding: 'utf8' });
  const draft = ignore('planning/issue.md');
  assert.equal(draft.status, 0, draft.stderr);
  const visible = ignore('.agents/skills/planning/SKILL.md', ...bundled);
  assert.equal(visible.status, 1, visible.stderr || `Ignored package files:\n${visible.stdout}`);
});

test('bundled text and generated reviewer files contain portable source references', () => {
  const files = readdirSync(plugin, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(?:md|toml|json|ts|yaml|yml)$/u.test(entry.name))
    .map(entry => join(entry.parentPath, entry.name))
    .filter(file => !relative(plugin, file).startsWith(join('evals', 'results')));
  assert.ok(files.length > 0, 'There are no bundled text files to inspect');
  const localReference = /(?:~\/|file:\/\/|\b[A-Za-z]:\\|\/(?:Users|home|tmp|var\/tmp|private\/var|Volumes)\/|Lost Gradient\/|(?:^|[\s"'\x60(])(?:\.\/)?(?:\.scratch|scratch)\/)/mu;
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), localReference, relative(repository, file));
  }
});

test('only the root harness environment directory is ignored', () => {
  for (const [path, status] of [
    ['.codex/environments/environment.toml', 0], ['.codex/environments/another-file', 0],
    ['nested/.codex/environments/example.toml', 1],
  ] as const) {
    assert.equal(spawnSync('git', ['check-ignore', '--no-index', '--quiet', '--', path], { cwd: repository }).status, status);
  }
});
