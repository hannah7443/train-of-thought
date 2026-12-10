// On-device archive (SPEC-info-ending-archive.md §3). Journeys are kept in
// this browser's IndexedDB only, and only after the person clicks KEEP IT.
// Nothing here is ever uploaded.
import { createStore, get, set, del, values, clear } from 'idb-keyval';
import { PROMPTS } from '../../shared/prompt.js';
import { wordCount } from './format.js';
import { prepareMemory } from './photos.js';

const store = createStore('train-of-thought', 'journeys');
const CONSENT = 'tot:keep-journeys'; // 'yes' | 'no'
const INFO_SEEN = 'tot:info-seen';

const ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode: just don't remember */
    }
  },
  del: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* nothing to do */
    }
  },
};

export const consent = () => ls.get(CONSENT);
export const setConsent = (v) => ls.set(CONSENT, v);
export const infoSeen = () => ls.get(INFO_SEEN) === '1';
export const markInfoSeen = () => ls.set(INFO_SEEN, '1');

/** Saved journeys, oldest first. Never throws (no IndexedDB → none). */
export async function listJourneys() {
  try {
    return (await values(store)).sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function deleteJourney(id) {
  await del(id, store);
}

/** "Forget everything": every journey and every remembered answer. */
export async function forgetEverything() {
  try {
    await clear(store);
  } finally {
    ls.del(CONSENT);
    ls.del(INFO_SEEN);
  }
}

/** Ask the browser not to clear our data when space runs low. */
export async function persist() {
  try {
    return (await navigator.storage?.persist?.()) || false;
  } catch {
    return false;
  }
}

/** True when there's less than ~25 MB left for this site. */
export async function spaceLow() {
  try {
    const e = await navigator.storage?.estimate?.();
    return !!(e && e.quota && e.quota - (e.usage || 0) < 25e6);
  } catch {
    return false;
  }
}

export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1 && /Mobile/.test(navigator.userAgent));
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const b64Blob = async (b64) => (await fetch(`data:image/jpeg;base64,${b64}`)).blob();
const urlBlob = async (url) => (await fetch(url)).blob();

/** One ride's numbers, for the journey record and the ending. */
export function rideStats(ride) {
  const ms = ride.stops.reduce((a, x) => a + (x.ms || 0), 0) || (ride.endedAt || performance.now()) - ride.startedAt;
  return {
    seconds: Math.round(ms / 1000),
    words: ride.stops.reduce((a, x) => a + wordCount(x.mine || ''), 0),
    keptMine: ride.stops.filter((x) => x.chosen === 'mine').length,
    keptAI: ride.stops.filter((x) => x.chosen && x.chosen !== 'mine').length,
  };
}

/**
 * Build the journey record from the app state and save it (same id = the same
 * 5 memories; riding the other train updates it to train "both").
 */
export async function saveJourney({ id, month, memories, aiResults, rides, latest, mapPng }) {
  const ride = rides[latest];
  const ai = await Promise.all(aiResults.map((p) => Promise.resolve(p).catch(() => ({ text: '' }))));
  const mems = [];
  for (const [i, mem] of memories.entries()) {
    await prepareMemory(mem).catch(() => {});
    const keyPhoto = mem.key.aiKey ? await b64Blob(mem.key.aiKey) : await urlBlob(mem.key.display || mem.key.thumb);
    const neighbors = [];
    for (const m of mem.photos) {
      if (m.isKey) continue;
      neighbors.push(m.photo.aiSmall ? await b64Blob(m.photo.aiSmall) : await urlBlob(m.photo.thumb));
    }
    const stop = ride.stops[i];
    mems.push({
      date: mem.date.toISOString(),
      day: mem.day,
      question: PROMPTS[i],
      keyPhoto,
      neighbors,
      yours: stop.mine || '',
      ai: ai[i]?.text || '',
      kept: stop.chosen === 'mine' ? 'mine' : 'ai',
    });
  }
  const perTrain = {};
  for (const [train, r] of Object.entries(rides)) {
    if (!r.endedAt) continue;
    perTrain[train] = {
      stats: rideStats(r),
      route: [...r.route],
      kept: r.stops.map((x) => (x.chosen === 'mine' ? 'mine' : 'ai')),
      yours: r.stops.map((x) => x.mine || ''),
    };
  }
  const prev = await get(id, store).catch(() => null);
  const journey = {
    id,
    month,
    createdAt: prev?.createdAt || Date.now(),
    updatedAt: Date.now(),
    train: Object.keys(perTrain).length > 1 ? 'both' : latest,
    latest,
    stats: rideStats(ride),
    memories: mems,
    route: [...ride.route],
    rides: perTrain,
    mapPng: mapPng || prev?.mapPng || null,
  };
  await set(id, journey, store);
  return journey;
}

/** A .zip with a folder per month: photos, journey.json (the words), map.png. */
export async function downloadArchive() {
  const journeys = await listJourneys();
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const used = new Map();
  for (const j of journeys) {
    const n = (used.get(j.month) || 0) + 1;
    used.set(j.month, n);
    const dir = zip.folder(n > 1 ? `${j.month}-${n}` : j.month);
    const words = { ...j, mapPng: undefined, memories: j.memories.map((m, i) => ({ ...m, keyPhoto: `memory-${i + 1}.jpg`, neighbors: m.neighbors.map((_, k) => `memory-${i + 1}-nearby-${k + 1}.jpg`) })) };
    dir.file('journey.json', JSON.stringify(words, null, 2));
    j.memories.forEach((m, i) => {
      dir.file(`memory-${i + 1}.jpg`, m.keyPhoto);
      m.neighbors.forEach((b, k) => dir.file(`memory-${i + 1}-nearby-${k + 1}.jpg`, b));
    });
    if (j.mapPng) dir.file('map.png', j.mapPng);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, 'train-of-thought-archive.zip');
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
