// Client side of /api/describe. One call per stop, first result only, cached
// in memory so "ride the other train" reuses it. Demo mode reads pre-generated
// captions from /demo/captions.json and never touches the network API.
import { longDate, clockTime } from './format.js';
import { prepareMemory } from './photos.js';

const TIMEOUT_MS = 8000;
export const FAIL_TEXT = "The AI couldn't describe this one.";

const cache = new Map(); // `${keyId}|${questionIndex}` -> Promise<{text, prompt, error?}>
let tokenPromise = null;
let demoCaptions = null;
let liveCalls = 0; // live descriptions asked for this session (the server allows 5)

export class SoldOutError extends Error {}

async function post(body, ms = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch('/api/describe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data };
  } finally {
    clearTimeout(t);
  }
}

function ticket() {
  if (!tokenPromise) {
    tokenPromise = post({ action: 'session' }).then(({ status, data }) => {
      if (status === 503) throw new SoldOutError();
      if (status !== 200 || !data.token) throw new Error('no ticket');
      return data.token;
    });
    tokenPromise.catch(() => (tokenPromise = null));
  }
  return tokenPromise;
}

async function liveDescribe(memory, questionIndex) {
  await prepareMemory(memory);
  const body = {
    questionIndex,
    date: longDate(memory.date),
    time: clockTime(memory.date),
    photos: memory.photos.map((m) => ({
      isKey: m.isKey,
      offsetMin: Math.round(m.offsetMin),
      data: m.isKey ? m.photo.aiKey : m.photo.aiSmall,
    })),
  };
  const token = await ticket();
  const { status, data } = await post({ ...body, token });
  if (status === 503) throw new SoldOutError();
  if (status !== 200 || !data.text) throw new Error(data.error || `HTTP ${status}`);
  return { text: data.text, prompt: data.prompt };
}

async function demoDescribe(memory, questionIndex) {
  if (!demoCaptions) demoCaptions = await (await fetch('/demo/captions.json')).json();
  const entry = demoCaptions?.[memory.key.id]?.[questionIndex];
  if (!entry) throw new Error('no demo caption');
  return { text: entry.text, prompt: entry.prompt };
}

/**
 * Returns a promise for { text, prompt, error } that never rejects, except
 * with SoldOutError (so the app can offer demo mode).
 */
export function describeMemory(memory, questionIndex, { demo = false } = {}) {
  const k = `${memory.key.id}|${questionIndex}`;
  if (!cache.has(k)) {
    if (!demo) liveCalls++;
    const p = (demo ? demoDescribe(memory, questionIndex) : liveDescribe(memory, questionIndex)).catch((err) => {
      if (err instanceof SoldOutError) throw err;
      return { text: '', prompt: '', error: FAIL_TEXT };
    });
    cache.set(k, p);
  }
  return cache.get(k);
}

/** How many live (not demo) descriptions this session has asked for. */
export const liveCallsUsed = () => liveCalls;

export function clearAiCache() {
  cache.clear();
}
