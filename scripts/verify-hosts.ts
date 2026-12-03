import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
const plugin = join(repository, 'plugin');
const shared = process.argv[2] === '--published';
const id = 'peanut-gallery@stevekinney';
const version = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8')).version;
const skills = readdirSync(join(plugin, 'skills')).sort();
const reviewers = readdirSync(join(plugin, 'agents')).sort().map(file => file.replace(/\.md$/, ''));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'peanut-gallery-hosts-')));
const project = join(scratch, 'project');
const env = {
  PATH: dirname(process.execPath) + delimiter + process.env.PATH,
  HOME: join(scratch, 'home'), CODEX_HOME: join(scratch, 'codex'), CLAUDE_CONFIG_DIR: join(scratch, 'claude'),
  // Keep the local catalog probe offline, including Codex's background marketplace refresh.
  ...(!process.argv[2] ? { GIT_ALLOW_PROTOCOL: 'file' } : {}),
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0',
  DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CODEX_APP_SERVER_DISABLE_MANAGED_CONFIG: '1', CI: '1',
};

function run(command: string, ...args: string[]) {
  return execFileSync(command, args, { cwd: project, env, encoding: 'utf8', timeout: 90_000, maxBuffer: 4_000_000 });
}

function compareInstalled(installed: string) {
  for (const item of readdirSync(plugin, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue;
    const relative = join(item.parentPath.slice(plugin.length), item.name);
    assert.deepEqual(readFileSync(join(installed, relative)), readFileSync(join(plugin, relative)), relative);
  }
}

function components(inventory: string, label: string) {
  const match = inventory.match(new RegExp('^\\s*' + label + ' \\((\\d+)\\)[ \\t]*(.*)$', 'm'));
  assert.ok(match, 'Missing Claude component group ' + label);
  const names = match[2].trim() ? match[2].split(/,\s*/).sort() : [];
  assert.equal(names.length, Number(match[1]));
  return names;
}

// Ask the host to assemble a real request. A loopback fixture observes its tool schema and ends the turn.
async function advertisedReviewers(expected: readonly string[], overrides: Readonly<Record<string, string>> = {}) {
  let catalog: string | undefined;
  const server = createServer(async (request, response) => {
    if (!request.url?.endsWith('/responses')) {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    try {
      catalog = JSON.stringify(JSON.parse(Buffer.concat(chunks).toString()).tools);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const events = [
      { type: 'response.created', response: { id: 'resp_catalog' } },
      { type: 'response.completed', response: { id: 'resp_catalog', status: 'completed', output: [] } },
    ];
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.end(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''));
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const provider = 'model_providers.fixture={name="Fixture",wire_api="responses",base_url="http://127.0.0.1:' + address.port + '/v1"}';
    const cli = spawn('codex', ['exec', '--ephemeral', '--trust', '--sandbox', 'read-only', '-c', 'model="fixture"', '-c', 'model_provider="fixture"', '-c', provider, 'Inspect the available reviewer catalog.'], {
      cwd: project, env, stdio: ['ignore', 'ignore', 'pipe'], timeout: 90_000,
    });
    let errorText = '';
    cli.stderr.setEncoding('utf8').on('data', chunk => { errorText += chunk; });
    const [status] = await once(cli, 'close');
    assert.equal(status, 0, errorText);
    assert.ok(catalog, 'Codex did not supply a tool catalog to the local fixture');
    for (const name of reviewers) {
      const definition = readFileSync(join(plugin, 'skills/setup/reviewers', name + '.toml'), 'utf8');
      const description = /^description = "(.*)"$/m.exec(definition)?.[1];
      assert.ok(description);
      assert.match(description, /Launch from a read-only Codex session/);
      assert.doesNotMatch(definition, /^sandbox_mode\s*=/m);
      assert.equal(catalog.includes(overrides[name] ?? description), expected.includes(name), 'Codex reviewer registration: ' + name);
      if (overrides[name]) assert.ok(!catalog.includes(description), 'Unexpected bundled reviewer instead of project override: ' + name);
    }
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

try {
  for (const directory of [env.HOME, env.CODEX_HOME, env.CLAUDE_CONFIG_DIR, project]) mkdirSync(directory);
  run('git', 'init', '--quiet');
  const local = join(scratch, 'marketplace');
  if (!shared && !process.argv[2]) {
    cpSync(join(repository, 'tests/marketplace'), local, { recursive: true });
    cpSync(plugin, join(local, 'plugin'), { recursive: true });
  }
  const source = process.argv[2] ?? local;
  run('claude', 'plugin', 'marketplace', 'add', shared ? 'stevekinney/agent-plugins#main' : source, '--scope', 'project');
  run('claude', 'plugin', 'install', id, '--scope', 'project');
  const [claude] = JSON.parse(run('claude', 'plugin', 'list', '--json')).filter((row: { id: string }) => row.id === id);
  assert.ok(claude.enabled && claude.scope === 'project' && claude.version === version);
  compareInstalled(claude.installPath);
  const details = run('claude', 'plugin', 'details', id);
  assert.deepEqual(components(details, 'Skills'), skills);
  assert.deepEqual(components(details, 'Agents'), reviewers);
  assert.deepEqual(components(details, 'Hooks'), []);
  console.log('Claude Code installed ' + version + ' at project scope and discovered eight skills and three reviewers.');

  if (shared) run('codex', 'plugin', 'marketplace', 'add', 'stevekinney/agent-plugins', '--ref', 'main');
  else run('codex', 'plugin', 'marketplace', 'add', source);
  const codex = JSON.parse(run('codex', 'plugin', 'add', id, '--json'));
  assert.equal(codex.pluginId, id);
  assert.equal(codex.version, version);
  compareInstalled(codex.installedPath);
  for (const [host, installed] of [['Claude Code', claude.installPath], ['Codex', codex.installedPath]]) {
    const status = JSON.parse(run(process.execPath, join(installed, 'skills/setup/scripts/status.ts')));
    assert.deepEqual(status, {
      boundedModels: {
        claude: { provider: 'haiku', model: 'claude-haiku-5-5', effort: 'low' },
        codex: { provider: 'luna', model: 'gpt-6-luna', effort: 'low' },
      },
      merge: { state: 'no-github-repository-specified' },
    });
    const example = (id: string, blockers: string[]) => ({ id, blockers, paths: [id], state: 'Ready', claimed: false, priority: 2 });
    const snapshot = { capacity: 2, issues: [example('child', ['base']), example('base', []), example('docs', []),
      { ...example('duplicate', []), state: 'Duplicate', claimed: true }, example('waiting', ['duplicate'])] };
    const selection = JSON.parse(execFileSync(process.execPath, [join(installed, 'skills/delivery/scripts/plan-batch.ts')], {
      cwd: project, env, input: JSON.stringify(snapshot), encoding: 'utf8',
    }));
    assert.deepEqual(selection.eligible, ['base', 'docs']);
    assert.deepEqual(selection.forecast, [['child']]);
    assert.deepEqual(selection.blocked.waiting, ['blocker-not-done:duplicate']);
    console.log(host + ' selected independent Ready issues and held the dependent issue for a later wave.');
    execFileSync(process.execPath, ['--test', join(repository, 'tests/readiness.test.ts'), join(repository, 'tests/merge-guard.test.ts'), join(repository, 'tests/push-identity.test.ts'), join(repository, 'tests/plan-apply-cli.test.ts')], {
      cwd: project, env: { ...env, PEANUT_GALLERY_PLUGIN_ROOT: installed }, stdio: 'inherit',
    });
    execFileSync(process.execPath, ['--test', join(repository, 'tests/typed-judgments.test.ts')], {
      cwd: project, env: { ...env, PEANUT_GALLERY_PLUGIN_ROOT: installed }, stdio: 'inherit',
    });
    execFileSync('python3', ['-B', join(repository, 'tests/test_layout_verifier.py')], {
      cwd: project, env: { ...process.env, PEANUT_GALLERY_PLUGIN_ROOT: installed }, stdio: 'inherit',
    });
    console.log(host + ' passed the layout regression matrix from ' + installed);
    for (const [variant, exit, verdict, findingCount] of [['good', 0, 'pass', 0], ['bad', 1, 'block', 15]] as const) {
      const command = join(installed, 'skills/design/scripts/workshop-replay.py');
      const result = spawnSync('python3', ['-B', command, variant], {
        cwd: project, env: process.env, encoding: 'utf8',
      });
      assert.equal(result.status, exit, result.stdout + result.stderr);
      const receipt = JSON.parse(result.stdout);
      assert.equal(receipt.verdict, verdict);
      assert.equal(receipt.findings.length, findingCount);
      console.log(host + ' python3 -B ' + command + ' ' + variant + ' → ' + verdict + ' (exit ' + exit + ', ' + findingCount + ' findings)');
    }
  }
  const prompt = run('codex', 'debug', 'prompt-input');
  for (const skill of skills) assert.ok(prompt.includes('peanut-gallery:' + skill + ':'), 'Missing Codex skill: ' + skill);
  await advertisedReviewers([]);
  const agents = join(project, '.codex', 'agents');
  mkdirSync(agents, { recursive: true });
  const overrideDescription = 'Probe project override for stickler review.';
  const override = readFileSync(join(codex.installedPath, 'skills/setup/reviewers/stickler.toml'), 'utf8')
    .replace(/^description = .+$/mu, 'description = ' + JSON.stringify(overrideDescription));
  const configuration = join(agents, 'stickler.toml');
  writeFileSync(configuration, override);
  const overrides = { stickler: overrideDescription };
  await advertisedReviewers(['stickler'], overrides);
  const installation = JSON.parse(run(process.execPath, join(codex.installedPath, 'skills/setup/scripts/install-reviewers.ts'), '--json', '--missing-only', project));
  assert.equal(installation.exitCode, 0);
  assert.match(installation.output, /Preserved project overrides: .*stickler\.toml/u);
  assert.equal(readFileSync(configuration, 'utf8'), override);
  await advertisedReviewers(reviewers, overrides);
  console.log('Codex installed ' + version + ', discovered missing reviewers in a fresh trusted session after setup, and loaded the preserved project override.');
  if (process.argv[2]) {
    const sibling = 'historian@stevekinney';
    run('claude', 'plugin', 'install', sibling, '--scope', 'project');
    run('codex', 'plugin', 'add', sibling, '--json');
    const claudeEntries = JSON.parse(run('claude', 'plugin', 'list', '--json'));
    const codexEntries = JSON.parse(run('codex', 'plugin', 'list', '--marketplace', 'stevekinney', '--json')).installed;
    for (const expected of [id, sibling]) {
      assert.ok(claudeEntries.some((row: { id: string; enabled: boolean }) => row.id === expected && row.enabled));
      assert.ok(codexEntries.some((row: { pluginId: string; enabled: boolean }) => row.pluginId === expected && row.enabled));
    }
    console.log('Both hosts list Peanut Gallery and Historian enabled from the same Steve Kinney marketplace.');
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
