import { readFileSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';

const MODEL = 'deepseek/deepseek-v4.1-flash';
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_PROMPT_CHARS = 8_000;

type ImageInput = { id: string; path: string; authorized: boolean };
type ReviewInput = { images: ImageInput[]; prompt: string; host: 'claude' | 'codex'; nativeReviewer: string };
type CheckedReviewInput = Omit<ReviewInput, 'images'> & { images: (ImageInput & { bytes: Buffer })[] };
export type ImageReview = { id: string; verdict: 'block' | 'pass' | 'abstain'; reason?: string };
export type ImageReviewReceipt = { provider: 'openrouter'; model: string; advisory: true; reviews: ImageReview[]; usage?: Record<string, number> };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateInput(value: unknown): CheckedReviewInput {
  if (!object(value) || (value.host !== 'claude' && value.host !== 'codex') || typeof value.prompt !== 'string' || !value.prompt.trim() ||
      value.prompt.length > MAX_PROMPT_CHARS || value.nativeReviewer !== 'visual-reviewer' ||
      !Array.isArray(value.images) || !value.images.length || value.images.length > MAX_IMAGES) throw new Error('invalid image review packet');
  const images = value.images as unknown[];
  const ids = new Set<string>();
  let totalBytes = 0;
  const checkedImages: (ImageInput & { bytes: Buffer })[] = [];
  for (const image of images) {
    if (!object(image) || typeof image.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(image.id) || ids.has(image.id) ||
        typeof image.path !== 'string' || !isAbsolute(image.path) || image.authorized !== true) throw new Error('image is not explicitly authorized');
    ids.add(image.id);
    const info = statSync(image.path);
    if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error('image is missing or too large');
    totalBytes += info.size;
    if (totalBytes > MAX_TOTAL_IMAGE_BYTES) throw new Error('image packet is too large');
    const bytes = readFileSync(image.path);
    if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('only PNG images are accepted');
    checkedImages.push({ ...(image as ImageInput), bytes });
  }
  return { images: checkedImages, prompt: value.prompt, host: value.host, nativeReviewer: value.nativeReviewer };
}

function parseResponse(value: unknown, ids: string[]): ImageReview[] {
  if (!object(value) || !Array.isArray(value.reviews) || value.reviews.length !== ids.length) throw new Error('invalid image review response');
  const seen = new Set<string>();
  const reviews: ImageReview[] = [];
  for (const review of value.reviews) {
    if (!object(review) || typeof review.id !== 'string' || !ids.includes(review.id) || seen.has(review.id) ||
        !['block', 'pass', 'abstain'].includes(String(review.verdict)) ||
        (review.reason !== undefined && (typeof review.reason !== 'string' || review.reason.length > 1_000))) throw new Error('invalid image review response');
    if (review.verdict !== 'abstain' && (typeof review.reason !== 'string' || !review.reason.trim())) throw new Error('substantive image review needs a reason');
    seen.add(review.id);
    reviews.push({ id: review.id, verdict: review.verdict as ImageReview['verdict'], ...(review.reason === undefined ? {} : { reason: review.reason }) });
  }
  if (seen.size !== ids.length) throw new Error('incomplete image review response');
  return reviews;
}

export async function reviewImages(packet: ReviewInput, options: { allowOpenRouter?: boolean } = {}): Promise<ImageReviewReceipt | undefined> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key || options.allowOpenRouter !== true) return undefined;
  const checked = validateInput(packet);
  const ids = checked.images.map(image => image.id);
  const content: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = [{ type: 'text', text: checked.prompt +
    '\nThe native ' + checked.nativeReviewer + ' remains required; your answer is advisory only. Return exactly one JSON object: ' +
    '{"reviews":[{"id":"<image id>","verdict":"block|pass|abstain","reason":"grounded observation"}]}. ' +
    'Include every listed image ID exactly once. A block or pass requires a non-empty grounded reason; use abstain when the image does not support a conclusion.' }];
  for (const image of checked.images) {
    content.push({ type: 'text', text: 'IMAGE_ID: ' + image.id });
    content.push({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + image.bytes.toString('base64') } });
  }
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL,
      provider: { require_parameters: true, data_collection: 'deny' }, modalities: ['text'], max_tokens: 2048, reasoning: { effort: 'none' },
      messages: [{ role: 'user', content }], response_format: { type: 'json_object' } }) });
  if (!response.ok) throw new Error('OpenRouter image review failed');
  const payload: unknown = await response.json();
  if (!object(payload) || !Array.isArray(payload.choices) || !payload.choices.length || !object(payload.choices[0]) || payload.choices[0].finish_reason !== 'stop' ||
      !object(payload.choices[0].message) || typeof payload.choices[0].message.content !== 'string') throw new Error('invalid image review response');
  const parsed = JSON.parse(payload.choices[0].message.content);
  const rawUsage = object(payload.usage) ? payload.usage : {};
  const usage: Record<string, number> = {};
  for (const [source, target] of [['prompt_tokens', 'inputTokens'], ['completion_tokens', 'outputTokens'], ['total_tokens', 'totalTokens'], ['cost', 'costUsd']] as const) {
    if (typeof rawUsage[source] === 'number' && Number.isFinite(rawUsage[source]) && rawUsage[source] >= 0) usage[target] = rawUsage[source];
  }
  return { provider: 'openrouter', model: typeof payload.model === 'string' && payload.model ? payload.model : MODEL, advisory: true, reviews: parseResponse(parsed, ids), ...(Object.keys(usage).length ? { usage } : {}) };
}

async function main() {
  try {
    const allowOpenRouter = process.argv.includes('--allow-openrouter');
    if (!process.env.OPENROUTER_API_KEY?.trim() || !allowOpenRouter) return;
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    const receipt = await reviewImages(JSON.parse(Buffer.concat(chunks).toString('utf8')), { allowOpenRouter });
    if (receipt) console.log(JSON.stringify(receipt));
  } catch { /* An optional advisory must never displace the required native reviewer. */ }
}

if (import.meta.main) await main();
