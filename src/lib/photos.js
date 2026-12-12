// Photo pipeline: read, date, filter, thumbnail, dedupe, group by day, pick 5 memories.
// Nothing is stored. Photos live in memory (object URLs) for this tab only.
import exifr from 'exifr';
import { dayKey, startOfDay, addDays } from './format.js';

export const WINDOW_DAYS = 30;
const MAX_PHOTOS = 300;
const THUMB = 240;
const AI_KEY = 768;
const AI_NEIGHBOR = 384;

// Common phone-screen pixel sizes (portrait), to drop screenshots saved as JPEG.
const SCREEN_SIZES = new Set([
  '1170x2532', '1179x2556', '1290x2796', '1284x2778', '1125x2436', '1242x2688', '828x1792',
  '750x1334', '1242x2208', '1080x2340', '1080x2400', '1440x3200', '1440x3120', '1080x1920',
  '1206x2622', '1320x2868',
]);

let nextId = 1;

// "Today" for the 30-day window. Real rides use now; the demo set brings its
// own fixed today so its dates (and the prompts sent about them) never drift.
let anchor = null;
const today = () => anchor || new Date();

/** The 30-day window ending today: [first day 00:00, end of today]. */
export function windowRange(now = today()) {
  const end = new Date(startOfDay(now).getTime() + 86400000 - 1);
  const start = addDays(startOfDay(now), -(WINDOW_DAYS - 1));
  return { start, end };
}

/** Day keys for the window, oldest first (30 entries). */
export function windowDays(now = today()) {
  const { start } = windowRange(now);
  return Array.from({ length: WINDOW_DAYS }, (_, i) => dayKey(addDays(start, i)));
}

function isScreenshot(file, w, h) {
  if (/png$/i.test(file.type) || /\.png$/i.test(file.name)) return true;
  if (/screen ?shot|screen_?recording/i.test(file.name)) return true;
  if (w && h) {
    const a = Math.min(w, h), b = Math.max(w, h);
    if (SCREEN_SIZES.has(`${a}x${b}`)) return true;
  }
  return false;
}

async function readMeta(file) {
  try {
    const m = await exifr.parse(file, {
      pick: ['DateTimeOriginal', 'CreateDate', 'Orientation', 'ExifImageWidth', 'ExifImageHeight'],
      translateValues: false,
      reviveValues: true,
    });
    const date = m?.DateTimeOriginal || m?.CreateDate;
    return {
      date: date instanceof Date && !isNaN(date) ? date : new Date(file.lastModified),
      orientation: m?.Orientation || 1,
      w: m?.ExifImageWidth || 0,
      h: m?.ExifImageHeight || 0,
    };
  } catch {
    return { date: new Date(file.lastModified), orientation: 1, w: 0, h: 0 };
  }
}

/** Decode anything (File, Blob, URL) to an ImageBitmap-like drawable with orientation applied. */
async function decode(src) {
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function dims(img) {
  return { w: img.width || img.naturalWidth, h: img.height || img.naturalHeight };
}

/** Draw into a canvas with longest side <= max, optional EXIF orientation fix (for raw EXIF thumbnails). */
function drawScaled(img, max, orientation = 1) {
  const { w, h } = dims(img);
  const s = Math.min(1, max / Math.max(w, h));
  const dw = Math.round(w * s), dh = Math.round(h * s);
  const rotate = orientation >= 5 && orientation <= 8;
  const c = document.createElement('canvas');
  c.width = rotate ? dh : dw;
  c.height = rotate ? dw : dh;
  const ctx = c.getContext('2d');
  switch (orientation) {
    case 3: ctx.translate(dw, dh); ctx.rotate(Math.PI); break;
    case 6: ctx.translate(dh, 0); ctx.rotate(Math.PI / 2); break;
    case 8: ctx.translate(0, dw); ctx.rotate(-Math.PI / 2); break;
    default: break;
  }
  ctx.drawImage(img, 0, 0, dw, dh);
  return c;
}

const toBlob = (canvas, q = 0.8) =>
  new Promise((r) => canvas.toBlob((b) => r(b), 'image/jpeg', q));

/** 8x8 average hash as a 64-char '0'/'1' string. */
function aHash(canvas) {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, 8, 8);
  const d = ctx.getImageData(0, 0, 8, 8).data;
  const g = [];
  for (let i = 0; i < 64; i++) g.push(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114);
  const avg = g.reduce((a, b) => a + b, 0) / 64;
  return g.map((v) => (v >= avg ? '1' : '0')).join('');
}

function hamming(a, b) {
  let n = 0;
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) n++;
  return n;
}

/** Thumbnail: the embedded EXIF thumbnail when there is one (fast), else a full decode. */
async function makeThumb(file, orientation) {
  try {
    const buf = await exifr.thumbnail(file);
    if (buf && buf.byteLength > 1000) {
      const img = await decode(new Blob([buf], { type: 'image/jpeg' }));
      // createImageBitmap applies no orientation to a bare thumbnail, so do it here.
      const c = drawScaled(img, THUMB, orientation);
      img.close?.();
      return c;
    }
  } catch {
    /* no embedded thumbnail */
  }
  const img = await decode(file);
  const c = drawScaled(img, THUMB);
  const full = dims(img);
  img.close?.();
  c.fullW = full.w;
  c.fullH = full.h;
  return c;
}

async function pool(items, size, fn) {
  let i = 0;
  const workers = Array.from({ length: size }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

/**
 * Load user-selected files. Returns { photos, stats }.
 * onProgress(done, total, photo?) is called as thumbnails become ready.
 */
export async function loadFiles(fileList, onProgress = () => {}) {
  anchor = null;
  const files = [...fileList].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));
  const stats = { selected: files.length, screenshots: 0, outside: 0, unreadable: 0, duplicates: 0, sampled: 0 };
  const { start, end } = windowRange();

  // 1. Dates first (header-only reads, fast), so we decode only what we keep.
  const metas = [];
  await pool(files, 8, async (file) => {
    const meta = await readMeta(file);
    if (isScreenshot(file, meta.w, meta.h)) return void stats.screenshots++;
    if (meta.date < start || meta.date > end) return void stats.outside++;
    metas.push({ file, ...meta });
  });
  metas.sort((a, b) => a.date - b.date);

  // 2. Cap, sampled evenly by date.
  let kept = metas;
  if (metas.length > MAX_PHOTOS) {
    kept = Array.from({ length: MAX_PHOTOS }, (_, i) => metas[Math.floor((i * metas.length) / MAX_PHOTOS)]);
    stats.sampled = metas.length - MAX_PHOTOS;
  }

  // 3. Thumbnails + hash, a few at a time so the page stays responsive.
  const photos = [];
  let done = 0;
  await pool(kept, 4, async (m) => {
    try {
      const canvas = await makeThumb(m.file, m.orientation);
      if (canvas.fullW && isScreenshot(m.file, canvas.fullW, canvas.fullH)) {
        stats.screenshots++;
        return;
      }
      const blob = await toBlob(canvas, 0.75);
      const photo = {
        id: `p${nextId++}`,
        file: m.file,
        date: m.date,
        day: dayKey(m.date),
        thumb: URL.createObjectURL(blob),
        hash: aHash(canvas),
        portrait: canvas.height >= canvas.width,
      };
      photos.push(photo);
      onProgress(++done, kept.length, photo);
    } catch {
      stats.unreadable++; // e.g. HEIC on desktop Chrome
      onProgress(++done, kept.length);
    }
  });
  photos.sort((a, b) => a.date - b.date);

  return { photos: dedupe(photos, stats), stats };
}

/** Drop bursts: same day, aHash distance <= 5 -> keep the first (photos in date order). */
function dedupe(photos, stats) {
  const out = [];
  const byDay = new Map();
  for (const p of photos) {
    const seen = byDay.get(p.day) || [];
    if (seen.some((q) => hamming(q.hash, p.hash) <= 5)) {
      stats.duplicates++;
      URL.revokeObjectURL(p.thumb);
      continue;
    }
    seen.push(p);
    byDay.set(p.day, seen);
    out.push(p);
  }
  return out;
}

/**
 * Add a later batch (photos added after the first) to the set: one set in
 * date order, near-duplicates across batches dropped, capped like a single load.
 */
export function mergeLoads(prev, next) {
  const stats = { ...prev.stats };
  for (const k of ['selected', 'screenshots', 'outside', 'unreadable', 'duplicates', 'sampled']) stats[k] = (prev.stats[k] || 0) + (next.stats[k] || 0);
  let photos = dedupe([...prev.photos, ...next.photos].sort((a, b) => a.date - b.date), stats);
  if (photos.length > MAX_PHOTOS) {
    const kept = Array.from({ length: MAX_PHOTOS }, (_, i) => photos[Math.floor((i * photos.length) / MAX_PHOTOS)]);
    const keep = new Set(kept);
    photos.forEach((p) => !keep.has(p) && URL.revokeObjectURL(p.thumb));
    stats.sampled += photos.length - MAX_PHOTOS;
    photos = kept;
  }
  return { photos, stats };
}

/** Demo set from /demo/manifest.json (fixed dates, its own "today"). */
export async function loadDemo() {
  const manifest = await (await fetch('/demo/manifest.json')).json();
  anchor = new Date(`${manifest.today}T12:00:00`);
  const photos = manifest.photos.map((p) => {
    const date = new Date(p.date); // local time, e.g. "2026-11-24T18:07"
    const url = `/demo/${p.file}`;
    return { id: p.id, url, date, day: dayKey(date), thumb: url, demo: true, portrait: true };
  });
  photos.sort((a, b) => a.date - b.date);
  return { photos, stats: { selected: photos.length } };
}

export function groupByDay(photos) {
  const m = new Map();
  for (const p of photos) {
    if (!m.has(p.day)) m.set(p.day, []);
    m.get(p.day).push(p);
  }
  return m;
}

/** A memory = key photo + up to 2 before and 2 after on the same day, nearest by time. */
export function buildMemory(key, dayPhotos) {
  const sorted = [...dayPhotos].sort((a, b) => a.date - b.date);
  const i = sorted.indexOf(key);
  const before = sorted.slice(Math.max(0, i - 2), i);
  const after = sorted.slice(i + 1, i + 3);
  const photos = [...before, key, ...after].map((p) => ({
    photo: p,
    isKey: p === key,
    offsetMin: (p.date - key.date) / 60000,
  }));
  return { key, day: key.day, date: key.date, photos, onlyPhoto: sorted.length === 1 };
}

function weightedPick(days, byDay) {
  const weights = days.map((d) => (byDay.get(d).length >= 2 ? 2 : 1));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < days.length; i++) {
    r -= weights[i];
    if (r <= 0) return days[i];
  }
  return days[days.length - 1];
}

/**
 * Pick 5 stops: split the window into 5 spans, one memory per span that has
 * photos (days with 2+ photos weighted 2x), fill gaps from the rest. One stop per day.
 */
export function pickMemories(photos, count = 5) {
  const byDay = groupByDay(photos);
  const days = windowDays();
  const span = Math.ceil(days.length / count);
  const chosen = [];
  const used = new Set();
  for (let s = 0; s < count; s++) {
    const candidates = days.slice(s * span, (s + 1) * span).filter((d) => byDay.has(d));
    if (!candidates.length) continue;
    const d = weightedPick(candidates, byDay);
    used.add(d);
    chosen.push(d);
  }
  let rest = [...byDay.keys()].filter((d) => !used.has(d));
  while (chosen.length < count && rest.length) {
    const d = weightedPick(rest, byDay);
    rest = rest.filter((x) => x !== d);
    chosen.push(d);
  }
  chosen.sort();
  return chosen.map((d) => {
    const list = byDay.get(d);
    const key = list[Math.floor(Math.random() * list.length)];
    return buildMemory(key, list);
  });
}

/** Make the larger copies a memory needs: display + AI-sized base64 JPEGs. Cached on the photo. */
export async function prepareMemory(memory) {
  await Promise.all(
    memory.photos.map(async (m) => {
      const p = m.photo;
      const size = m.isKey ? AI_KEY : AI_NEIGHBOR;
      const field = m.isKey ? 'aiKey' : 'aiSmall';
      if (p[field] && (!m.isKey || p.display)) return;
      const img = await decode(p.file || p.url);
      const c = drawScaled(img, size);
      img.close?.();
      const blob = await toBlob(c, 0.8);
      p[field] = await blobToBase64(blob);
      if (m.isKey && !p.display) p.display = p.demo ? p.url : URL.createObjectURL(blob);
    })
  );
  return memory;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}
