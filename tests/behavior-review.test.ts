import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const script = resolve(process.env.PEANUT_GALLERY_PLUGIN_ROOT || 'plugin', 'skills/delivery/scripts/review-behavior.ts');

test('packaged behavior review routes provider failures and retains evidence', () => {
  const bin = mkdtempSync(join(tmpdir(), 'review-worker-test-'));
  try {
    const worker = join(bin, 'codex');
    function setup(fail: string, evidence = { kind: 'counterexample', input: 0, reason: 'old and new differ' } as Record<string, unknown>) {
      writeFileSync(worker, `#!/bin/sh
case "$*" in *--sandbox\\ read-only*) ;; *) exit 2;; esac
case "$*" in *${fail}*) exit 1;; esac
cat >/dev/null
echo '{"type":"item.completed","item":{"type":"command_execution","command":"compare","exit_code":0,"aggregated_output":"different"}}'
echo '{"type":"item.completed","item":{"type":"agent_message","text":${JSON.stringify(JSON.stringify(evidence))}}}'
echo '{"type":"turn.completed"}'
`, { mode: 0o700 });
    }
    function invoke(stage: string, key: string, environment: NodeJS.ProcessEnv = {}, allowOpenRouter = true) {
      const result = spawnSync(process.execPath, [script, stage, ...(stage === 'inconclusive' ? [join(bin, 'first-receipt.json')] : []),
        ...(allowOpenRouter ? ['--allow-openrouter'] : [])], {
        input: 'Synthetic preservation contract', encoding: 'utf8',
        env: { ...process.env, PATH: bin + ':' + process.env.PATH, OPENROUTER_API_KEY: key, ...environment },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stderr, '');
      return JSON.parse(result.stdout);
    }
    setup('unmatched');
    assert.deepEqual(invoke('first', 'fixture', {}, false), { next: 'review-in-current-host', attempts: [] });
    assert.deepEqual(invoke('first', '  '), { next: 'review-in-current-host', attempts: [] });
    assert.equal(invoke('first', 'fixture', { TMPDIR: join(bin, 'missing') }).next, 'review-in-current-host');
    const first = invoke('first', 'fixture');
    assert.deepEqual(first.attempts, [{ model: 'z-ai/glm-5.3', available: true, decisive: true }]);
    assert.deepEqual(first.commands, [{ command: 'compare', exit: 0, output: 'different' }]);
    assert.equal(first.next, 'verify-evidence');
    assert.equal(invoke('inconclusive', 'fixture').next, 'review-in-current-host');
    writeFileSync(join(bin, 'first-receipt.json'), JSON.stringify(first));
    assert.deepEqual(invoke('inconclusive', 'fixture').attempts, [{ model: 'anthropic/claude-sonnet-5.5', available: true, decisive: true }]);
    assert.equal(invoke('inconclusive', 'fixture').next, 'finish-in-current-host');
    setup('unmatched', { kind: 'inconclusive', reason: 'unbounded' });
    assert.deepEqual(invoke('first', 'fixture').attempts.map((a: { model: string }) => a.model),
      ['z-ai/glm-5.3', 'anthropic/claude-sonnet-5.5']);
    writeFileSync(join(bin, 'first-receipt.json'), JSON.stringify(invoke('first', 'fixture')));
    assert.deepEqual(invoke('inconclusive', 'fixture').attempts, []);
    setup('unmatched', { kind: 'exhaustive', domain: 'two booleans', expected: 4, distinct: 4, mismatches: 0, reason: 'complete equal' });
    assert.equal(invoke('first', 'fixture').model, 'z-ai/glm-5.3');
    setup('unmatched', { kind: 'exhaustive', domain: 'two booleans', expected: 4, distinct: 3, mismatches: 0, reason: 'sample' });
    assert.equal(invoke('first', 'fixture').model, 'anthropic/claude-sonnet-5.5');
    setup('glm-5.3');
    assert.equal(invoke('first', 'fixture').model, 'anthropic/claude-sonnet-5.5');
    setup('--model');
    const failed = invoke('first', 'fixture');
    assert.equal(failed.next, 'review-in-current-host');
    assert.deepEqual(failed.attempts.map((a: { available: boolean }) => a.available), [false, false]);
    writeFileSync(worker, `#!/bin/sh
echo '{"type":"item.completed","item":{"type":"agent_message","text":"Unable to run shell"}}'
echo '{"type":"turn.completed"}'
`);
    assert.equal(invoke('first', 'fixture').next, 'review-in-current-host');
    writeFileSync(worker, '#!/bin/sh\necho broken\n');
    assert.equal(invoke('inconclusive', 'fixture').next, 'review-in-current-host');
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});
