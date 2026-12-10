// The one place that talks to Claude. Used by /api/describe and by
// scripts/gen-demo-captions.mjs, so demo captions come from the same pipeline.
import Anthropic from '@anthropic-ai/sdk';
import {
  PROMPTS,
  MODEL,
  buildSystemPrompt,
  imageLabels,
  promptTranscript,
} from '../../shared/prompt.js';

const MAX_IMAGES = 5;
const MAX_IMAGE_B64 = 600_000; // ~450 KB of JPEG; the client sends ~100-200 KB

export class InputError extends Error {}

/**
 * Validate and normalize a request body.
 * body: { questionIndex, date, time, photos: [{ isKey, offsetMin, data }] }
 *   data = base64 JPEG (no data: prefix), in time order.
 */
export function parseInput(body) {
  if (!body || typeof body !== 'object') throw new InputError('Missing body');
  const qi = Number(body.questionIndex);
  if (!Number.isInteger(qi) || qi < 0 || qi >= PROMPTS.length) throw new InputError('Bad question');
  const date = String(body.date || '').slice(0, 60);
  const time = String(body.time || '').slice(0, 20);
  if (!date || !time) throw new InputError('Missing date/time');
  const photos = Array.isArray(body.photos) ? body.photos : [];
  if (photos.length < 1 || photos.length > MAX_IMAGES) throw new InputError('Bad photo count');
  const keys = photos.filter((p) => p && p.isKey);
  if (keys.length !== 1) throw new InputError('Need exactly one key photo');
  const clean = photos.map((p) => {
    const data = String(p.data || '');
    if (!data || data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(data)) {
      throw new InputError('Bad image');
    }
    const offsetMin = Math.max(-1440, Math.min(1440, Math.round(Number(p.offsetMin) || 0)));
    return { isKey: !!p.isKey, offsetMin, data };
  });
  return { question: PROMPTS[qi], questionIndex: qi, date, time, photos: clean };
}

/** Build the exact request. Returns { system, labels, transcript }. */
export function buildPrompt(input) {
  const system = buildSystemPrompt({
    date: input.date,
    time: input.time,
    hasNeighbors: input.photos.length > 1,
    question: input.question,
  });
  const labels = imageLabels(input.photos, input.time);
  return { system, labels, transcript: promptTranscript({ system, labels }) };
}

/**
 * One call, first result, no retries for a "better" answer.
 * @returns {Promise<{text:string, prompt:string, model:string}>}
 */
export async function describe(input, { apiKey, model = MODEL, timeoutMs = 7500 } = {}) {
  const { system, labels, transcript } = buildPrompt(input);
  const client = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 0 });

  const content = [];
  input.photos.forEach((p, i) => {
    content.push({ type: 'text', text: labels[i] });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.data } });
  });

  const response = await client.messages.create({
    model,
    max_tokens: 1024,
    // Short captions; low effort keeps it fast enough for the 8 s client timeout.
    output_config: { effort: 'low' },
    system,
    messages: [{ role: 'user', content }],
  });

  if (response.stop_reason === 'refusal') {
    const err = new Error('refused');
    err.code = 'refusal';
    throw err;
  }
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) throw new Error('empty');
  return { text, prompt: transcript, model };
}
