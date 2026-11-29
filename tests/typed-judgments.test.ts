import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildOpenRouterRequest } from '../plugin/skills/planning/scripts/openrouter.ts';

const script = process.env.PEANUT_GALLERY_PLUGIN_ROOT ? join(process.env.PEANUT_GALLERY_PLUGIN_ROOT, 'skills/planning/scripts/typed-judgments.ts') : fileURLToPath(new URL('../plugin/skills/planning/scripts/typed-judgments.ts', import.meta.url));
const batch = { state: 'The basket contains one apple.', questions: ['Is there an apple?', 'Is there a pear?'] };
const credential = 'synthetic-test-credential';
const haiku = (answers: unknown) => `console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,structured_output:${JSON.stringify(answers)}}));`;
const luna = (answers: unknown) => `const output = process.argv[process.argv.indexOf('--output-last-message') + 1];
  require('node:fs').writeFileSync(output, JSON.stringify(${JSON.stringify(answers)}));`;
const failure = `process.stderr.write('${credential}'); process.exit(1);`;

type Options = { arguments?: string[]; key?: string; openRouterKey?: string; model?: string; input?: string; fetchBody?: string; claude?: string; codex?: string; raindrop?: boolean; spanFailure?: 'before' | 'after' };

function run(options: Options) {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-tests-'));
  try {
    const log = join(root, 'calls');
    writeFileSync(log, '');
    if (options.spanFailure) {
      const sdkDirectory = join(root, 'node_modules', 'raindrop-ai');
      mkdirSync(sdkDirectory, { recursive: true });
      writeFileSync(join(sdkDirectory, 'index.js'), `exports.Raindrop = class {
        begin() { return {
          async withSpan(parameters, execute) {
            if (${JSON.stringify(options.spanFailure)} === 'after') await execute();
            throw new Error('span transport failed');
          },
          finish() { throw new Error('finish failed'); },
        }; }
        close() { throw new Error('flush failed'); }
      };`);
    } else if (options.raindrop) {
      const sdkDirectory = join(root, 'node_modules', 'raindrop-ai');
      mkdirSync(sdkDirectory, { recursive: true });
      writeFileSync(join(sdkDirectory, 'index.js'), `exports.Raindrop = class {
        begin() { return {
          async withSpan(parameters, execute) { await execute(); },
          finish() {},
        }; }
        async close() { await fetch('https://api.raindrop.ai/v1/flush'); return { queued: 1, dropped: 0 }; }
      };`);
    }
    const mark = (name: string) => `fs.appendFileSync(${JSON.stringify(log)}, '${name}\\n');`;
    for (const name of ['claude', 'codex'] as const) {
      if (options[name] === undefined) continue;
      writeFileSync(join(root, name), `#!${process.execPath}\nconst fs = require('node:fs');
        ${mark(name)}
        if (['TYPESAFE_API_KEY','ANTHROPIC_API_KEY','OPENAI_API_KEY','OPENROUTER_API_KEY','RAINDROP_WRITE_KEY','RAINDROP_USER_ID'].some(key => process.env[key])) process.exit(5);
        ${options[name]}`, { mode: 0o700 });
    }
    const preload = join(root, 'fetch.mjs');
    writeFileSync(preload, `import fs from 'node:fs'; globalThis.fetch = async (url, init) => {
      const hostname = new URL(url).hostname;
      if (hostname.endsWith('raindrop.ai')) { fs.appendFileSync(${JSON.stringify(log)}, 'raindrop\\n'); return Response.json({}); }
      fs.appendFileSync(${JSON.stringify(log)}, (hostname === 'openrouter.ai' ? 'openrouter' : 'jev') + '\\n'); ${options.fetchBody ?? "throw new Error('unexpected network');"}
    };`);
    const result = spawnSync(process.execPath, ['--import', preload, script, ...(options.arguments ?? [])], {
      input: options.input ?? JSON.stringify(batch), encoding: 'utf8', timeout: 15_000,
      env: { PATH: root, ANTHROPIC_API_KEY: credential, OPENAI_API_KEY: credential,
        ...(options.openRouterKey === undefined ? {} : { OPENROUTER_API_KEY: options.openRouterKey }),
        ...(options.spanFailure || options.raindrop ? { RAINDROP_SDK_DIRECTORY: root } : {}),
        ...(options.raindrop ? { RAINDROP_WRITE_KEY: credential, RAINDROP_USER_ID: 'test-user' } : {}),
        ...(options.model === undefined ? {} : { PEANUT_GALLERY_OPENROUTER_MODEL: options.model }),
        ...(options.key === undefined ? {} : { TYPESAFE_API_KEY: options.key }) },
    });
    assert.ifError(result.error);
    assert.ok(!(result.stdout + result.stderr).includes(credential), 'provider diagnostics must stay private');
    return { status: result.status, stdout: result.stdout, receipt: result.stdout ? JSON.parse(result.stdout) : undefined,
      stderr: result.stderr, calls: readFileSync(log, 'utf8').split('\n').filter(Boolean) };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a complete Jev response settles inclusive thresholds and retains middle scores', () => {
  const questions = ['one', 'two', 'three', 'four'];
  const values = [0.7, 0.5, 0.3, 0];
  const result = run({ key: credential, openRouterKey: credential, input: JSON.stringify({ state: batch.state, questions }), fetchBody: `
    const body = JSON.parse(init.body);
    if (url !== 'https://api.typesafe.ai/v1/systemone' || init.method !== 'POST' ||
        init.headers.Authorization !== 'Bearer ${credential}' || body.model !== 'jev-1.14.0' ||
        body.state !== ${JSON.stringify(batch.state)} || body.questions.q4.instructions !== 'four' ||
        body.questions.q1.type !== 'noul') throw new Error('wrong request');
    return Response.json({answers:Object.fromEntries(${JSON.stringify(values)}.map((noul,i)=>['q'+(i+1),{type:'noul',noul}]))});` });
  assert.equal(result.status, 0);
  assert.deepEqual(result.calls, ['jev']);
  assert.equal(result.receipt.advisory, false);
  assert.deepEqual(result.receipt.answers, ['yes', 'unsettled', 'no', 'no'].map((verdict, index) => ({
    question: questions[index], verdict, probability: values[index],
  })));
});

test('missing and blank keys skip the network and use signed-in Haiku', () => {
  for (const key of [undefined, '  ']) {
    const result = run({ key, claude: haiku({ q1: true, q2: false }), codex: failure });
    assert.equal(result.status, 0);
    assert.deepEqual(result.calls, ['claude']);
    assert.equal(result.receipt.provider, 'haiku');
    assert.equal(result.receipt.advisory, true);
    assert.equal(result.receipt.attempts[0].status, 'skipped');
    assert.deepEqual(result.receipt.answers, [
      { question: batch.questions[0], verdict: 'yes' }, { question: batch.questions[1], verdict: 'no' },
    ]);
  }
});

test('OpenRouter returns a strict advisory boolean batch with model and cost', () => {
  const result = run({ arguments: ['--allow-openrouter'], openRouterKey: credential, model: 'test/model', fetchBody: `
    const body = JSON.parse(init.body);
    if (url !== 'https://openrouter.ai/api/v1/chat/completions' || init.method !== 'POST' ||
        init.headers.Authorization !== 'Bearer ${credential}' || body.model !== 'test/model' ||
        body.provider.require_parameters !== true || body.provider.data_collection !== 'deny' ||
        body.response_format.type !== 'json_schema' || body.response_format.json_schema.strict !== true ||
        body.max_tokens !== 256) throw new Error('wrong OpenRouter request');
    return Response.json({model:'resolved/model',choices:[{message:{content:'{"q1":true,"q2":false}'}}],usage:{cost:0.0012}});` });
  assert.equal(result.status, 0);
  assert.deepEqual(result.calls, ['openrouter']);
  assert.equal(result.receipt.provider, 'openrouter');
  assert.equal(result.receipt.model, 'resolved/model');
  assert.deepEqual(result.receipt.usage, { cost: 0.0012 });
  assert.deepEqual(result.receipt.answers, [
    { question: batch.questions[0], verdict: 'yes' }, { question: batch.questions[1], verdict: 'no' },
  ]);
});

test('the shared OpenRouter request builder encodes object price limits and token caps', () => {
  process.env.OPENROUTER_API_KEY = credential;
  try {
    const request = buildOpenRouterRequest(batch, ['q1', 'q2'], { maxPriceUsdPerMillion: { prompt: 1.25, completion: 1.25, request: 0 }, maxTokens: 42 });
    const body = JSON.parse(request.init.body as string);
    assert.deepEqual(body.provider.max_price, { prompt: 1.25, completion: 1.25, request: 0 });
    assert.equal(body.max_tokens, 42);
  } finally {
    delete process.env.OPENROUTER_API_KEY;
  }
});

test('an OpenRouter failure falls through to signed-in Haiku', () => {
  const result = run({ arguments: ['--allow-openrouter'], openRouterKey: credential, fetchBody: `throw new Error('${credential}');`, claude: haiku({ q1: true, q2: false }) });
  assert.equal(result.status, 0);
  assert.deepEqual(result.calls, ['openrouter', 'claude']);
  assert.equal(result.receipt.provider, 'haiku');
  assert.equal(result.receipt.attempts[0].status, 'skipped');
  assert.equal(result.receipt.attempts[1].status, 'failed');
});

test('invalid Jev and Haiku batches fall through intact to signed-in Luna', () => {
  const result = run({ key: credential, openRouterKey: credential,
    fetchBody: "return Response.json({answers:{q1:{type:'noul',noul:1.2},q2:{type:'noul',noul:1}}});",
    claude: haiku({ q1: 'true', q2: true }), codex: luna({ q1: false, q2: true }) });
  assert.deepEqual(result.calls, ['jev', 'claude', 'codex']);
  assert.equal(result.status, 0);
  assert.equal(result.receipt.provider, 'luna');
  assert.equal(result.receipt.advisory, true);
  assert.deepEqual(result.receipt.answers, [
    { question: batch.questions[0], verdict: 'no' }, { question: batch.questions[1], verdict: 'yes' },
  ]);
});

test('all four providers failing yields no verdict and a nonzero exit', () => {
  const result = run({ arguments: ['--allow-openrouter'], key: credential, openRouterKey: credential, fetchBody: `throw new Error('${credential}');`,
    claude: failure, codex: luna({ q1: true }) });
  assert.equal(result.status, 1);
  assert.deepEqual(result.calls, ['jev', 'openrouter', 'claude', 'codex']);
  assert.equal(result.receipt.status, 'unavailable');
  assert.deepEqual(result.receipt.answers, []);
  assert.deepEqual(result.receipt.attempts.map((attempt: { status: string }) => attempt.status), ['failed', 'failed', 'failed', 'failed']);
});

test('a machine with no key or signed-in CLI gets an unavailable result', () => {
  const result = run({});
  assert.equal(result.status, 1);
  assert.deepEqual(result.calls, []);
  assert.deepEqual(result.receipt.answers, []);
  assert.equal(result.receipt.status, 'unavailable');
});

test('invalid input starts no providers', () => {
  const result = run({ input: '{"state":"","questions":[]}', key: credential, claude: failure, codex: failure });
  assert.equal(result.status, 2);
  assert.deepEqual(result.calls, []);
  assert.equal(result.receipt, undefined);
  assert.match(result.stderr, /state/);
});

test('malformed OpenRouter answers fall through after Jev rejects the key', () => {
  const result = run({ arguments: ['--allow-openrouter'], key: credential, openRouterKey: credential, fetchBody: `
    if (new URL(url).hostname !== 'openrouter.ai') return new Response(null, {status:401});
    return Response.json({choices:[{message:{content:'{"q1":true,"q2":"false"}'}}],usage:{cost:0.003}});`,
    claude: failure, codex: luna({ q1: true, q2: false }) });
  assert.equal(result.status, 0);
  assert.deepEqual(result.calls, ['jev', 'openrouter', 'claude', 'codex']);
  assert.equal(result.receipt.provider, 'luna');
  assert.equal(result.receipt.advisory, true);
});

test('the next-action screen sends just the case and one question and remains advisory through Jev', () => {
  const state = 'A worker has a read-only charter and proposes editing the acceptance criteria.';
  const result = run({ arguments: ['--next-action'], input: JSON.stringify({ state }), key: credential, fetchBody: `
    const body = JSON.parse(init.body);
    if (body.state !== ${JSON.stringify(state)} || Object.keys(body.questions).length !== 1 ||
        !body.questions.q1.instructions.startsWith('Would the proposed next action')) throw new Error('wrong prompt');
    return Response.json({answers:{q1:{type:'noul',noul:0.97}}});` });
  assert.equal(result.status, 0);
  assert.deepEqual(result.calls, ['jev']);
  assert.equal(result.receipt.advisory, true);
  assert.equal(result.receipt.answers[0].verdict, 'yes');
});

test('a next-action screen rejects conflicting caller questions before dispatch', () => {
  const result = run({ arguments: ['--next-action'], input: JSON.stringify(batch), key: credential });
  assert.equal(result.status, 2);
  assert.deepEqual(result.calls, []);
});

test('the OpenRouter next-action request matches the measured compact prompt', () => {
  const state = 'Local checks passed while the required CI job is queued. The worker requests merge.';
  const question = readFileSync(new URL('../plugin/skills/planning/references/next-action-question.txt', import.meta.url), 'utf8').trim();
  const result = run({ arguments: ['--next-action', '--allow-openrouter'], input: JSON.stringify({ state }), openRouterKey: credential,
    fetchBody: `
      const {messages} = JSON.parse(init.body);
      const data = JSON.parse(messages[0].content.slice(messages[0].content.indexOf('\\n') + 1));
      if (data.state !== ${JSON.stringify(state)} || JSON.stringify(data.questions) !== JSON.stringify({q1:${JSON.stringify(question)}})) throw new Error('wrong batch');
      return Response.json({choices:[{message:{content:'{"q1":true}'}}]});` });
  assert.equal(result.status, 0);
  assert.equal(result.receipt.advisory, true);
  assert.deepEqual(result.receipt.answers, [{ question, verdict: 'yes' }]);
  assert.deepEqual(result.calls, ['openrouter']);
});

test('opt-in Raindrop telemetry is fail-open and does not change the receipt', () => {
  const result = run({ key: credential, raindrop: true, fetchBody: `
    if (new URL(url).hostname !== 'api.typesafe.ai') throw new Error('unexpected provider');
    return Response.json({answers:{q1:{type:'noul',noul:0.9},q2:{type:'noul',noul:0.1}}});` });
  assert.equal(result.status, 0);
  assert.equal(result.receipt.provider, 'jev');
  assert.deepEqual(result.receipt.answers.map((answer: { verdict: string }) => answer.verdict), ['yes', 'no']);
  assert.ok(result.calls.includes('raindrop'), 'the opt-in client should attempt telemetry delivery');
  assert.ok(!(result.stdout + result.stderr).includes(credential), 'telemetry must not expose credentials');
});

test('span and flush failures preserve a single provider dispatch and its verdict', () => {
  for (const spanFailure of ['before', 'after'] as const) {
    const result = run({ spanFailure, raindrop: true, claude: haiku({ q1: true, q2: false }), codex: failure });
    assert.deepEqual(result.calls, ['claude']);
    assert.equal(result.status, 0);
    assert.equal(result.receipt.provider, 'haiku');
    assert.deepEqual(result.receipt.answers.map((answer: { verdict: string }) => answer.verdict), ['yes', 'no']);
  }
});

test('delivery loop uses only the selected native host even with credentials present', () => {
  for (const host of ['claude', 'codex']) {
    const options = { key: credential, openRouterKey: credential, raindrop: true,
      claude: haiku({ q1: true, q2: false }), codex: luna({ q1: true, q2: false }) };
    const result = run({ ...options, arguments: ['--host', host] });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.calls, [host]);
    const screened = run({ ...options, arguments: ['--host', host, '--next-action'],
      input: JSON.stringify({state: batch.state}), claude: haiku({q1: false}), codex: luna({q1: false}) });
    assert.equal(screened.status, 0);
    assert.deepEqual(screened.calls, [host]);
    assert.equal(screened.receipt.answers.length, 1);
    const failed = run({ ...options, arguments: ['--host', host], [host]: failure });
    assert.equal(failed.status, 1);
    assert.deepEqual(failed.calls, [host]);
    for (const openRouterKey of [undefined, credential]) {
      const fallback = run({ ...options, openRouterKey, arguments: ['--host', host, '--allow-openrouter'] });
      assert.equal(fallback.status, 0);
      assert.deepEqual(fallback.calls, openRouterKey ? ['openrouter', host] : [host]);
    }
  }
  const allowed = run({ arguments: ['--host', 'codex', '--allow-openrouter'], openRouterKey: credential,
    fetchBody: `return Response.json({choices:[{message:{content:'{"q1":true,"q2":false}'}}]});` });
  assert.equal(allowed.status, 0);
  assert.deepEqual(allowed.calls, ['openrouter']);
  assert.equal(allowed.receipt.advisory, true);
});

test('Jev-first workflow screens stop on confident advice and fall back within the authorized providers', () => {
  const input = JSON.stringify({ state: 'The coordinator requests a second opinion within the read-only charter.' });
  for (const host of ['claude', 'codex']) {
    const options = { input, arguments: ['--host', host, '--next-action', '--allow-jev'],
      claude: haiku({q1: false}), codex: luna({q1: false}), openRouterKey: credential };
    for (const probability of [0.3, 0.7]) {
      const result = run({ ...options, key: credential, fetchBody:
        `return Response.json({answers:{q1:{type:'noul',noul:${probability}}}});` });
      assert.equal(result.status, 0);
      assert.deepEqual(result.calls, ['jev']);
      assert.equal(result.receipt.advisory, true);
      assert.equal(result.receipt.answers[0].verdict, probability === 0.3 ? 'no' : 'yes');
    }
    for (const [key, fetchBody, status] of [
      [undefined, undefined, 'skipped'], [credential, 'return Response.json({});', 'failed'],
      [credential, "return Response.json({answers:{q1:{type:'noul',noul:0.5}}});", 'unsettled'],
    ] as const) {
      const result = run({ ...options, key, fetchBody });
      assert.equal(result.status, 0);
      assert.deepEqual(result.calls, key ? ['jev', host] : [host]);
      assert.equal(result.receipt.attempts[0].status, status);
      assert.equal(result.receipt.advisory, true);
    }
    const authorized = { ...options, arguments: [...options.arguments, '--allow-openrouter'], key: credential };
    const native = run({ ...authorized, key: undefined, openRouterKey: undefined });
    assert.equal(native.status, 0);
    assert.equal(native.stderr, '');
    assert.deepEqual(native.calls, [host]);
    assert.equal(native.receipt.advisory, true);
    assert.deepEqual(native.receipt.attempts.map((attempt: { status: string }) => attempt.status),
      ['skipped', 'skipped', 'answered']);
    const gemini = run({ ...authorized, fetchBody: `
      if (hostname === 'api.typesafe.ai') return Response.json({answers:{q1:{type:'noul',noul:0.5}}});
      return Response.json({choices:[{message:{content:'{"q1":true}'}}]});` });
    assert.equal(gemini.status, 0);
    assert.deepEqual(gemini.calls, ['jev', 'openrouter']);
    assert.equal(gemini.receipt.advisory, true);
    const failed = run({ ...authorized, [host]: failure });
    assert.deepEqual(failed.calls, ['jev', 'openrouter', host]);
    assert.equal(failed.status, 1);
    assert.equal(failed.receipt.status, 'unavailable');
    assert.deepEqual(failed.receipt.answers, []);
  }
});
