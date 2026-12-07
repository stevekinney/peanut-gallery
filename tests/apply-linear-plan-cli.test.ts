import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

test('the documented packet previews from an installed skill with no credentials and leaves no state', t => {
  const root = resolve(process.env.PEANUT_GALLERY_PLUGIN_ROOT ?? 'plugin', 'skills/planning');
  const examples = readFileSync(join(root, 'references/linear-plan-apply.md'), 'utf8').split('```json\n');
  const packet = JSON.parse(examples[1].split('\n```')[0]);
  const workspace = mkdtempSync(join(tmpdir(), 'peanut-apply-cli-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  writeFileSync(join(workspace, 'packet.json'), JSON.stringify(packet));
  const draft = readFileSync(join(root, 'references/checker-format.md'), 'utf8').split('```markdown\n')[1].split('\n```')[0];
  writeFileSync(join(workspace,'first-issue.md'),draft);
  const run = (...flags: string[]) => spawnSync(process.execPath, [join(root, 'scripts/apply-linear-plan.ts'), 'packet.json', ...flags], {
    cwd: workspace, env: { PATH: process.env.PATH }, encoding: 'utf8',
  });
  const preview = run('--dry-run');
  assert.equal(preview.status, 0, preview.stderr);
  const result = JSON.parse(preview.stdout);
  assert.equal(result.phase, 'complete');
  assert.ok(result.writes.some((w: {input: {description?: string}}) => w.input.description?.startsWith('## Brief')));
  const refused = run();
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /LINEAR_API_KEY/);
  assert.deepEqual(readdirSync(workspace), ['first-issue.md','packet.json']);
});
