import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pluginRoot = process.env.PEANUT_GALLERY_PLUGIN_ROOT || fileURLToPath(new URL('../plugin', import.meta.url));
const { reviewImages } = await import(pathToFileURL(join(pluginRoot, 'skills/design/scripts/review-image.ts')).href);

const credential = 'test-secret';
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const packet = (path: string, host: 'claude' | 'codex' = 'claude') => ({ host, nativeReviewer: 'visual-reviewer', prompt: 'Check the supplied capture for concrete layout defects.', images: [{ id: 'capture-light', path, authorized: true }] });

test('the optional image read is identical on both hosts and remains advisory', async t => {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-image-review-'));
  const path = join(root, 'capture.png');
  writeFileSync(path, png);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENROUTER_API_KEY;
  const requests: unknown[] = [];
  process.env.OPENROUTER_API_KEY = credential;
  globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    return Response.json({ model: 'deepseek/deepseek-v4.1-flash', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reviews: [{ id: 'capture-light', verdict: 'abstain' }] }) } }], usage: { cost: 0.0001 } });
  };
  try {
    for (const host of ['claude', 'codex'] as const) {
      const receipt = await reviewImages(packet(path, host), { allowOpenRouter: true });
      assert.deepEqual(receipt?.reviews, [{ id: 'capture-light', verdict: 'abstain' }]);
      assert.equal(receipt?.advisory, true);
    }
    assert.equal(requests.length, 2);
    const body = requests[0] as Record<string, any>;
    assert.equal(body.model, 'deepseek/deepseek-v4.1-flash');
    assert.deepEqual(body.reasoning, { effort: 'none' });
    assert.equal(body.max_tokens, 2048);
    assert.equal(body.provider.data_collection, 'deny');
    assert.deepEqual(body.modalities, ['text']);
    assert.deepEqual(body.response_format, { type: 'json_object' });
    assert.equal(body.messages[0].content[1].text, 'IMAGE_ID: capture-light');
    assert.equal(body.messages[0].content[2].image_url.url, 'data:image/png;base64,' + png.toString('base64'));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = originalKey;
  }
});

test('no key or opt-in performs no external read, and unauthorized input is rejected', async t => {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-image-review-'));
  const path = join(root, 'capture.png');
  writeFileSync(path, png);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENROUTER_API_KEY;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('must not call provider'); };
  try {
    delete process.env.PEANUT_GALLERY_ALLOW_OPENROUTER_IMAGE_REVIEW;
    process.env.OPENROUTER_API_KEY = credential;
    assert.equal(await reviewImages(packet(path)), undefined);
    await assert.rejects(() => reviewImages({ ...packet(path), images: [{ id: 'capture-light', path, authorized: false }] }, { allowOpenRouter: true }));
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = originalKey;
  }
});

test('duplicate or missing response IDs fail closed', async t => {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-image-review-'));
  const path = join(root, 'capture.png');
  writeFileSync(path, png);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = credential;
  globalThis.fetch = async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reviews: [{ id: 'wrong', verdict: 'pass' }] }) } }] });
  try { await assert.rejects(() => reviewImages(packet(path), { allowOpenRouter: true })); }
  finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = originalKey;
  }
});

test('the CLI stays silent for keyless, non-opted-in and provider-failure paths', t => {
  const root = mkdtempSync(join(tmpdir(), 'peanut-gallery-image-review-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = join(pluginRoot, 'skills/design/scripts/review-image.ts');
  const input = JSON.stringify({ host: 'codex', nativeReviewer: 'visual-reviewer', prompt: 'review', images: [{ id: 'missing', path: join(root, 'missing.png'), authorized: true }] });
  const baseEnv = { ...process.env, OPENROUTER_API_KEY: undefined };
  const keyless = spawnSync(process.execPath, [script], { input, encoding: 'utf8', env: baseEnv });
  assert.equal(keyless.status, 0);
  assert.equal(keyless.stdout, '');
  assert.equal(keyless.stderr, '');
  const noOptIn = spawnSync(process.execPath, [script], { input, encoding: 'utf8', env: { ...process.env, OPENROUTER_API_KEY: credential } });
  assert.equal(noOptIn.status, 0);
  assert.equal(noOptIn.stdout, '');
  assert.equal(noOptIn.stderr, '');
  const preload = join(root, 'provider-failure.mjs');
  writeFileSync(preload, "globalThis.fetch = async () => { throw new Error('provider unavailable'); };\n");
  const failure = spawnSync(process.execPath, ['--import', preload, script, '--allow-openrouter'], { input, encoding: 'utf8', env: { ...process.env, OPENROUTER_API_KEY: credential } });
  assert.equal(failure.status, 0);
  assert.equal(failure.stdout, '');
  assert.equal(failure.stderr, '');
});
