import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = process.env.PEANUT_GALLERY_PLUGIN_ROOT
  ? join(process.env.PEANUT_GALLERY_PLUGIN_ROOT, 'skills/planning/scripts/typed-judgments.ts')
  : fileURLToPath(new URL('../plugin/skills/planning/scripts/typed-judgments.ts', import.meta.url));
const batch = { state: 'The basket contains one apple.', questions: ['Is there an apple?', 'Is there a pear?'] };
const secret = 'synthetic-test-credential';

function run(args: string[], input: unknown = batch, answers: unknown = { q1: true, q2: false }, failedHost?: string, changedModel?: string, missingHost?: string) {
  const folder = mkdtempSync(join(tmpdir(), 'peanut-gallery-native-'));
  try {
    const calls = join(folder, 'calls.jsonl');
    writeFileSync(calls, '');
    for (const host of ['claude', 'codex']) {
      if (host === missingHost) continue;
      writeFileSync(join(folder, host), `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const leaked = Object.values(process.env).includes(${JSON.stringify(secret)});
const advisorDisabled = process.env.CLAUDE_CODE_DISABLE_ADVISOR_TOOL === '1';
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({host:${JSON.stringify(host)}, args, leaked, advisorDisabled,
  prompt:fs.readFileSync(0,'utf8')}) + '\\n');
if (${host === failedHost}) {
  console.error(${JSON.stringify(secret)});
  process.exit(1);
}
const answers = ${JSON.stringify(answers)};
const model = ${JSON.stringify(changedModel ?? (host === 'claude' ? 'claude-haiku-5-5' : 'gpt-6-luna'))};
if (${host === 'claude'}) console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,structured_output:answers,modelUsage:{[model]:{}}}));
else {
  console.error('model: ' + model);
  fs.writeFileSync(args[args.indexOf('--output-last-message') + 1], JSON.stringify(answers));
}
`, { mode: 0o700 });
    }
    const result = spawnSync(process.execPath, [script, ...args], {
      input: JSON.stringify(input), encoding: 'utf8', env: {
        PATH: folder, TYPESAFE_API_KEY: secret, OPENROUTER_API_KEY: secret,
        ANTHROPIC_API_KEY: secret, OPENAI_API_KEY: secret,
      },
    });
    assert.ifError(result.error);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(secret, 'u'));
    return { status: result.status, stderr: result.stderr, receipt: result.stdout ? JSON.parse(result.stdout) : undefined,
      calls: readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('native judgment pins model and low effort on the selected host', () => {
  for (const host of ['claude', 'codex']) {
    const result = run(['--host', host]);
    const model = host === 'claude' ? 'claude-haiku-5-5' : 'gpt-6-luna';
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.calls.length, 1);
    const [call] = result.calls;
    assert.equal(call.host, host);
    assert.equal(call.args[call.args.indexOf('--model') + 1], model);
    assert.equal(call.leaked, false);
    if (host === 'claude') {
      assert.equal(call.args[call.args.indexOf('--effort') + 1], 'low');
      assert.equal(call.advisorDisabled, true);
    } else {
      assert.ok(call.args.includes('model_reasoning_effort="low"'));
      assert.ok(call.args.includes('model_provider="openai"'));
    }
    assert.deepEqual(result.receipt.requested, { model, effort: 'low' });
    assert.equal(result.receipt.resolvedModel, model);
    assert.deepEqual(result.receipt.answers.map((answer: { verdict: string }) => answer.verdict), ['yes', 'no']);
    assert.equal(result.receipt.advisory, true);
    assert.equal(result.receipt.attempts.length, 1);
  }
});

test('native next-action isolates the fixed question and fails without switching hosts', () => {
  const input = { state: 'The candidate has no release evidence.' };
  for (const host of ['claude', 'codex']) {
    const args = ['--host', host, '--next-action'];
    const passing = run(args, input, { q1: true });
    assert.equal(passing.status, 0);
    const question = readFileSync(new URL('../plugin/skills/planning/references/next-action-question.txt', import.meta.url), 'utf8').trim();
    assert.ok(passing.calls[0].prompt.includes(JSON.stringify({ state: input.state, questions: { q1: question } })));
    assert.deepEqual(passing.receipt.answers, [{ question, verdict: 'yes' }]);
    for (const failure of [run(args, input, { q1: 'yes' }), run(args, input, {}, host)]) {
      assert.equal(failure.status, 1);
      assert.equal(failure.stderr, '');
      assert.equal(failure.receipt.status, 'unavailable');
      assert.deepEqual(failure.receipt.answers, []);
      assert.deepEqual(failure.calls.map(call => call.host), [host]);
    }
  }
});

test('a reported model substitution cannot supply an advisory verdict', () => {
  for (const host of ['claude', 'codex']) {
    const result = run(['--host', host], batch, { q1: true, q2: false }, undefined, 'different-model');
    assert.equal(result.status, 1);
    assert.deepEqual(result.receipt.answers, []);
    assert.equal(result.calls.length, 1);
  }
});

test('a missing host executable reports unavailable and never calls the other host', () => {
  for (const host of ['claude', 'codex']) {
    const result = run(['--host', host], batch, {}, undefined, undefined, host);
    assert.equal(result.status, 1);
    assert.equal(result.stderr, '');
    assert.equal(result.receipt.status, 'unavailable');
    assert.deepEqual(result.receipt.answers, []);
    assert.equal(result.receipt.attempts[0].reason, host + ' CLI not found in PATH');
    assert.deepEqual(result.calls, []);
  }

  const claudeOnly = run(['--host', 'claude'], batch, { q1: true, q2: false }, undefined, undefined, 'codex');
  assert.equal(claudeOnly.status, 0);
  assert.deepEqual(claudeOnly.calls.map(call => call.host), ['claude']);
});

test('invalid input and removed routing flags dispatch nothing', () => {
  for (const args of [[], ['--host', 'unknown'], ['--host', 'claude', '--allow-jev'],
    ['--host', 'codex', '--allow-openrouter'], ['--host', 'claude', '--next-action']]) {
    const result = run(args);
    assert.equal(result.status, 2);
    assert.deepEqual(result.calls, []);
  }
});
