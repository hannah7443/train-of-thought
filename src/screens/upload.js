// 3. Picture upload (Figma `picture upload-1/-2/-3`).
// Before: the prompt and the dot that opens the file picker.
// After choosing photos (or the sample ride): the "lens bloom" stream from
// SPEC-lens-bloom.md, which doubles as the loading screen.
import { gsap } from 'gsap';
import { h, box, bleedBox, footage, reducedMotion } from '../lib/dom.js';
import { linesSvg, extendEnds } from '../lib/lines.js';
import { loadFiles, loadDemo, mergeLoads } from '../lib/photos.js';
import { MAP_BG } from '../lib/map-data.js';
import { go, setPhotos, nav } from '../main.js';
import { startBloom } from './upload-bloom.js';

const TEX = { tex: '/media/figma/tex-blue.webp', img: [-148.5, -161, 1539, 1026] };
// `picture upload-1`: straight across.
const STRAIGHT = { name: 'upload-blue', ...TEX, at: [2, 384], d: 'M0 10H1277.5' };
// `picture upload-3`: across, then down at the right, with a rounded corner.
const R = 50;
const TURNING = { name: 'upload-turn', ...TEX, at: [2, 382], d: `M0 10H${1117 - R}A${R} ${R} 0 0 1 1117 ${10 + R}V466.962` };
const TURNING_STAGE = `M2 392H${1119 - R}A${R} ${R} 0 0 1 1119 ${392 + R}V848.962`; // same path, in stage coordinates
// White station dot at the middle of the corner, and its distance along the path.
const CORNER = { x: 1119 - R + R * Math.SQRT1_2, y: 392 + R - R * Math.SQRT1_2, s: 1117 - R + (Math.PI * R) / 4 };


export default function upload(root, { autoDemo = false } = {}) {
  const [bx, by, bw, bh] = MAP_BG.rect;
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'sr-only', tabindex: '-1' });

  const title = h('p.t-head.upload-head.shadow', { style: { left: '281px', top: '207px', width: '720px' }, text: 'BEFORE WE DEPART,' });
  const ask = h('p.t-head.upload-head.shadow', {
    style: { left: '272px', top: '568px', width: '720px' },
    text: "SELECT EVERY PHOTO YOU'D LIKE TO REFLECT ON FROM THE LAST 30 DAYS.",
  });
  const dot = h('button.upload-dot', {
    type: 'button',
    'aria-label': 'Choose photos from the last 30 days',
    style: box(613, 367, 54, 54), // centred on the stage and in the drop box, on the blue line
    onclick: () => input.click(),
  });
  // Only used for messages (e.g. what was left out); empty to begin with.
  const notes = h('div.upload-notes.t-small.shadow', { style: { left: '240px', top: '658px', width: '800px' } }, h('p'));
  const sample = h('button.link', {
    type: 'button',
    style: { left: '490px', top: '742px', width: '300px', textAlign: 'center' },
    text: 'Ride with sample photos',
    onclick: () => startDemo(),
  });
  // What leaves the device, and what may stay on it (CLAUDE.md, SPEC-info-ending-archive.md §3).
  const privacy = h('p.upload-privacy.shadow', {
    text: 'Your photos stay on this device. Only the photos in your 5 memories are sent to an AI to be described. Nothing is saved. You can choose to keep your journeys on this device at the end.',
  });
  const status = h('p.upload-status.geist.shadow', { style: { left: '240px', top: '529px', width: '800px' }, 'aria-live': 'polite' });
  // Drop zone in the middle, around the dot. The whole screen takes a drop;
  // this shows where, and lights up while photos are dragged over.
  const dropZone = h(
    'div.drop-zone',
    { style: box(392, 280, 496, 228), 'aria-hidden': 'true', onclick: () => !busy && input.click() },
    h('p.drop-hint.t-small.shadow', { text: 'or drag and drop photos here' })
  );
  const straight = linesSvg([STRAIGHT]);
  const turning = linesSvg([TURNING]);
  turning.style.opacity = 0;
  const turnPath = turning.querySelector('path');
  const cornerDot = h('div.dot.station.has', { style: { left: `${CORNER.x}px`, top: `${CORNER.y}px`, opacity: 0, pointerEvents: 'none' } });
  const tealBg = footage('teal', [-148, 0, 1559, 877]);
  const scrim = h('div.bloom-scrim', { style: { opacity: 0 } });

  // Bloom-phase UI: a live counter, top left.
  const counter = h('p.bloom-count.shadow', { 'aria-live': 'polite', style: { opacity: 0 } });
  // CONTINUE, on the intro once photos are in: the only way on to the stream.
  const cont = h('button.btn.bloom-continue', { type: 'button', text: '[ CONTINUE → ]', style: { opacity: 0, visibility: 'hidden' } });
  const hint = dropZone.querySelector('.drop-hint');

  root.append(
    h('img.cover', { src: MAP_BG.src, alt: '', style: bleedBox(bx, by, bw, bh) }),
    tealBg,
    scrim,
    straight,
    turning,
    dropZone,
    dot,
    title,
    ask,
    notes,
    sample,
    privacy,
    status,
    cornerDot,
    counter,
    cont,
    input
  );

  // The blue line runs on to the window's edges.
  extendEnds(straight);
  const turnStubs = extendEnds(turning);

  let busy = false; // reading photos
  let bloom = null;
  let leaving = false;
  let departed = false; // CONTINUE (or the sample ride): the stream is on
  let loaded = null; // { photos, stats } chosen so far; more can be added until CONTINUE
  const seenFiles = new Set(); // name|size|modified: the same file chosen twice counts once
  const timers = [];
  const followers = [];
  const later = (ms, f) => timers.push(setTimeout(f, ms));

  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 'S'}`;
  const leftOutText = (stats) =>
    [stats.screenshots && `${stats.screenshots} screenshots`, stats.duplicates && `${stats.duplicates} near-duplicates or repeats`, stats.outside && `${stats.outside} older than 30 days`, stats.unreadable && `${stats.unreadable} unreadable (HEIC on this browser?)`, stats.sampled && `${stats.sampled} sampled out`].filter(Boolean).join(', ');

  // ---------- choosing (the intro stays up) ----------

  // What's been chosen so far, under the drop box, and CONTINUE.
  function showChosen(batchStats) {
    const { photos } = loaded;
    const days = new Set(photos.map((p) => p.day)).size;
    status.textContent = `${plural(photos.length, 'PHOTO')} · ${plural(days, 'DAY')}`;
    const left = batchStats && leftOutText(batchStats);
    notes.firstChild.textContent = left ? `Left out: ${left}.` : '';
    hint.textContent = 'add more: click or drop photos here';
    dot.setAttribute('aria-label', 'Add more photos');
    sample.style.visibility = 'hidden';
    cont.disabled = false;
    if (cont.style.visibility !== 'visible') {
      cont.style.visibility = 'visible';
      gsap.to(cont, { opacity: 1, duration: 0.5, onComplete: () => cont.classList.add('blink') });
    }
  }

  async function handleFiles(fileList) {
    if (busy || departed || !fileList?.length) return;
    // The same file picked again counts once.
    const key = (f) => `${f.name}|${f.size}|${f.lastModified}`;
    const files = [...fileList].filter((f) => !seenFiles.has(key(f)));
    const repeated = fileList.length - files.length;
    if (!files.length) {
      notes.firstChild.textContent = 'Those photos were already added.';
      return;
    }
    files.forEach((f) => seenFiles.add(key(f)));
    busy = true;
    cont.disabled = true;
    const before = status.textContent;
    status.textContent = 'READING PHOTOS…';
    try {
      let n = 0;
      const result = await loadFiles(files, (done, total) => (status.textContent = `READING PHOTOS… ${++n}/${total}`));
      result.stats.duplicates += repeated;
      busy = false;
      if (!result.photos.length) {
        const left = leftOutText(result.stats);
        if (loaded) {
          status.textContent = before;
          notes.firstChild.textContent = `None of those could be added${left ? `: ${left}` : ''}.`;
          cont.disabled = false;
          return;
        }
        status.textContent = '';
        title.textContent = 'NO PHOTOS FROM THE LAST 30 DAYS.';
        ask.textContent = 'TRY AGAIN, OR RIDE WITH SAMPLE PHOTOS.';
        notes.firstChild.textContent = left ? `Left out: ${left}.` : 'Nothing was selected.';
        return;
      }
      if (!loaded) {
        title.textContent = 'BEFORE WE DEPART,';
        ask.textContent = "SELECT EVERY PHOTO YOU'D LIKE TO REFLECT ON FROM THE LAST 30 DAYS.";
      }
      loaded = loaded ? mergeLoads(loaded, result) : result;
      showChosen(result.stats);
    } catch (err) {
      console.error(err);
      busy = false;
      files.forEach((f) => seenFiles.delete(key(f)));
      status.textContent = loaded ? before : '';
      notes.firstChild.textContent = 'Something went wrong reading those photos.';
      cont.disabled = !loaded;
    }
  }

  // ---------- departing: the stream, then the map ----------

  const MIN_STREAM_MS = 4000; // the stream shows at least this long…
  const MAX_STREAM_MS = 9000; // …and at most this long, then the train leaves

  // The intro fades away and the stream takes over the screen.
  function beginBloom() {
    departed = true;
    const intro = [title, ask, notes, sample, privacy, dot, status, dropZone, cont];
    cont.classList.remove('blink');
    gsap.to(intro, { opacity: 0, duration: 0.5, onComplete: () => intro.forEach((e) => (e.style.visibility = 'hidden')) });
    gsap.to(straight, { opacity: 0, duration: 0.6 });
    gsap.to([turning, cornerDot], { opacity: 1, duration: 0.6 });
    gsap.to(scrim, { opacity: 1, duration: 0.8 });
    gsap.to(counter, { opacity: 1, duration: 0.5, delay: 0.3 });
    counter.textContent = '';
    const t0 = performance.now();
    // The photos ride through once, then the train leaves (never so soon that
    // a small set is barely seen). The set keeps repeating meanwhile, so
    // there are always photos on the line for the line to vanish behind.
    bloom = startBloom({
      stage: root,
      path: TURNING_STAGE,
      before: cornerDot,
      onPassed: () => later(Math.max(0, MIN_STREAM_MS - (performance.now() - t0)), leave),
    });
    later(MAX_STREAM_MS, leave);
  }

  // Into the stream, one by one; `gapMs` spaces them out as if being processed.
  async function feed(photos, gapMs) {
    let n = 0;
    for (const photo of photos) {
      if (!bloom) return;
      counter.textContent = plural(++n, 'PHOTO');
      await bloom.addPhoto(photo);
      if (gapMs) await new Promise((r) => later(reducedMotion() ? 0 : gapMs, r));
    }
    if (!bloom) return;
    bloom.setPhotos(photos);
    const days = new Set(photos.map((p) => p.day)).size;
    counter.textContent = `${plural(photos.length, 'PHOTO')} · ${plural(days, 'DAY')}`;
  }

  function depart() {
    if (busy || departed || !loaded) return;
    setPhotos(loaded.photos, loaded.stats, { demo: false });
    beginBloom();
    feed(loaded.photos, loaded.photos.length > 60 ? 0 : 60);
  }
  cont.addEventListener('click', depart);

  async function startDemo() {
    if (busy || departed) return;
    busy = true;
    const result = await loadDemo();
    busy = false;
    setPhotos(result.photos, result.stats, { demo: true });
    beginBloom();
    feed(result.photos, 110);
  }

  // Leaving: the stream eases up to speed and stops taking on photos; the
  // blue line disappears right behind the last one, as if the train takes it
  // along, down and off the screen. The map then draws its lines in, blue first.
  // Whatever happens to the animation below, the map always comes: a hard
  // deadline, and any error goes straight there.
  let gone = false;
  const toMap = (draw) => {
    if (gone) return;
    gone = true;
    go('map', { mode: 'empty', draw });
  };
  function leave() {
    if (leaving) return;
    leaving = true;
    if (reducedMotion() || !bloom) return toMap(false);
    later(4000, () => toMap(true));
    try {
      leaveAnimated();
    } catch (err) {
      console.error(err);
      toMap(false);
    }
  }
  function leaveAnimated() {
    bloom.drain(); // speed-up settings: CONFIG in upload-bloom.js
    gsap.to(counter, { opacity: 0, duration: 0.5 });
    gsap.to(turnStubs, { opacity: 0, duration: 0.4 }); // the line leaves from its start
    const len = turnPath.getTotalLength();
    turnPath.style.strokeDasharray = `${len} ${len}`;
    let tailS = 0;
    let dotGone = false;
    const follow = () => {
      const t = bloom?.tail();
      if (Number.isFinite(t)) tailS = Math.max(tailS, t - 12);
      else tailS += 70; // all gone: finish wiping the line off
      turnPath.style.strokeDashoffset = `${-Math.max(0, tailS)}`;
      if (!dotGone && tailS > CORNER.s) {
        dotGone = true;
        gsap.to(cornerDot, { opacity: 0, scale: 0.4, duration: 0.25 });
      }
      if (tailS >= len) {
        gsap.ticker.remove(follow);
        followers.splice(followers.indexOf(follow), 1);
        // Meanwhile the moving footage has faded, leaving the map underneath.
        later(150, () => toMap(true));
      }
    };
    followers.push(follow);
    gsap.ticker.add(follow);
    gsap.to([tealBg, scrim], { opacity: 0, duration: 1.1, delay: 0.3, ease: 'power1.inOut' });
  }

  input.addEventListener('change', () => {
    handleFiles([...input.files]);
    input.value = ''; // so the same photos can be chosen again
  });
  if (autoDemo) startDemo();
  nav(root, { back: () => go('preview'), home: true });

  // Drag and drop: files from Finder, the Photos app on a Mac, or the photo
  // library on an iPad/iPhone (drag photos out of Photos into Safari). Folders
  // are opened too. Listened for on the window so a drop anywhere counts, and
  // a missed drop never makes the browser open the photo instead.
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  let depth = 0;
  const setOver = (on) => dropZone.classList.toggle('over', on);
  const onEnter = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!busy && !departed) setOver(++depth > 0);
  };
  const onOver = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = busy || departed ? 'none' : 'copy';
  };
  const onLeave = (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) setOver(false);
  };
  const onDrop = async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    setOver(false);
    if (busy || departed) return;
    const files = await droppedFiles(e.dataTransfer);
    if (files.length) handleFiles(files);
    else notes.firstChild.textContent = 'No photos in what was dropped.';
  };
  const dnd = { dragenter: onEnter, dragover: onOver, dragleave: onLeave, drop: onDrop };
  Object.entries(dnd).forEach(([k, f]) => window.addEventListener(k, f));

  if (autoDemo) startDemo();
  nav(root, { back: () => go('preview'), home: true });

  return () => {
    followers.forEach((f) => gsap.ticker.remove(f));
    bloom?.stop();
    bloom = null;
    timers.forEach(clearTimeout);
    Object.entries(dnd).forEach(([k, f]) => window.removeEventListener(k, f));
  };
}

const IMAGE_NAME = /\.(heic|heif|jpe?g|png|webp)$/i;
const isImage = (f) => f.type.startsWith('image/') || IMAGE_NAME.test(f.name);

/** Every image file in a drop, folders opened (read synchronously first: the list empties after the event). */
async function droppedFiles(dt) {
  const items = [...(dt.items || [])].filter((it) => it.kind === 'file');
  const entries = items.map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  // Some browsers (iOS Safari) give files but no entries.
  if (!entries.length || !entries.some((en) => en.isDirectory)) {
    const files = dt.files?.length ? [...dt.files] : items.map((it) => it.getAsFile()).filter(Boolean);
    return files.filter(isImage);
  }
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) {
      const f = await new Promise((res) => entry.file(res, () => res(null)));
      if (f && isImage(f)) out.push(f);
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      // readEntries returns at most ~100 at a time: keep reading until empty.
      for (;;) {
        const batch = await new Promise((res) => reader.readEntries(res, () => res([])));
        if (!batch.length) break;
        for (const child of batch) await walk(child);
      }
    }
  };
  for (const en of entries) await walk(en);
  return out;
}
