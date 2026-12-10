// 3. Picture upload (Figma `picture upload-1/-2/-3`).
// Before: the prompt and the dot that opens the file picker.
// After choosing photos (or the sample ride): the "lens bloom" stream from
// SPEC-lens-bloom.md, which doubles as the loading screen.
import { gsap } from 'gsap';
import { h, box, bleedBox, footage, reducedMotion } from '../lib/dom.js';
import { linesSvg, extendEnds } from '../lib/lines.js';
import { loadFiles, loadDemo } from '../lib/photos.js';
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

const HOLD_MS = 2000; // after processing, before CONTINUE shows
const IDLE_MS = 6000; // CONTINUE goes by itself after this long with no input

export default function upload(root, { autoDemo = false } = {}) {
  const [bx, by, bw, bh] = MAP_BG.rect;
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'sr-only', tabindex: '-1' });

  const title = h('p.t-head.geist.shadow', { style: { left: '281px', top: '207px', width: '720px' }, text: 'BEFORE WE DEPART,' });
  const ask = h('p.t-head.geist.shadow', {
    style: { left: '272px', top: '542px', width: '720px' },
    text: "SELECT EVERY PHOTO YOU'D LIKE TO REFLECT ON FROM THE LAST 30 DAYS.",
  });
  const dot = h('button.upload-dot', {
    type: 'button',
    'aria-label': 'Choose photos from the last 30 days',
    style: box(604.5, 367, 54, 54),
    onclick: () => input.click(),
  });
  // Only used for messages (e.g. what was left out); empty to begin with.
  const notes = h('div.upload-notes.t-small.shadow', { style: { left: '240px', top: '640px', width: '800px' } }, h('p'));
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
  const status = h('p.upload-status.geist.shadow', { style: { left: '240px', top: '450px', width: '800px' }, 'aria-live': 'polite' });
  const straight = linesSvg([STRAIGHT]);
  const turning = linesSvg([TURNING]);
  turning.style.opacity = 0;
  const turnPath = turning.querySelector('path');
  const cornerDot = h('div.dot.station.has', { style: { left: `${CORNER.x}px`, top: `${CORNER.y}px`, opacity: 0, pointerEvents: 'none' } });
  const tealBg = footage('teal', [-148, 0, 1559, 877]);
  const scrim = h('div.bloom-scrim', { style: { opacity: 0 } });

  // Bloom-phase UI: a live counter, top left, and CONTINUE once it's done.
  const counter = h('p.bloom-count.shadow', { 'aria-live': 'polite', style: { opacity: 0 } });
  const leftOut = h('p.bloom-left.t-small.shadow', { style: { opacity: 0 } });
  const cont = h('button.btn.bloom-continue', { type: 'button', text: '[ CONTINUE → ]', style: { opacity: 0, visibility: 'hidden' } });

  root.append(
    h('img.cover', { src: MAP_BG.src, alt: '', style: bleedBox(bx, by, bw, bh) }),
    tealBg,
    scrim,
    straight,
    turning,
    dot,
    title,
    ask,
    notes,
    sample,
    privacy,
    status,
    cornerDot,
    counter,
    leftOut,
    cont,
    input
  );

  // The blue line runs on to the window's edges.
  extendEnds(straight);
  const turnStubs = extendEnds(turning);

  let busy = false;
  let bloom = null;
  let count = 0;
  let idleTimer = 0;
  let leaving = false;
  const timers = [];
  const followers = [];

  const setCount = (n) => {
    count = n;
    counter.textContent = `${n} PHOTO${n === 1 ? '' : 'S'}`;
  };

  // The intro fades away and the stream takes over the screen.
  function beginBloom() {
    const intro = [title, ask, notes, sample, privacy, dot, status];
    gsap.to(intro, { opacity: 0, duration: 0.5, onComplete: () => intro.forEach((e) => (e.style.visibility = 'hidden')) });
    gsap.to(straight, { opacity: 0, duration: 0.6 });
    gsap.to([turning, cornerDot], { opacity: 1, duration: 0.6 });
    gsap.to(scrim, { opacity: 1, duration: 0.8 });
    gsap.to(counter, { opacity: 1, duration: 0.5, delay: 0.3 });
    setCount(0);
    // The dot stays on top; when the photos (and their repeat) have been through, move on.
    bloom = startBloom({ stage: root, path: TURNING_STAGE, before: cornerDot, onEnd: () => leave() });
  }

  function restoreIntro() {
    bloom?.stop();
    bloom = null;
    [title, ask, notes, sample, privacy, dot, status].forEach((e) => (e.style.visibility = ''));
    gsap.to([title, ask, notes, sample, privacy, dot, status], { opacity: 1, duration: 0.4 });
    gsap.to(straight, { opacity: 1, duration: 0.4 });
    gsap.to([turning, cornerDot, scrim, counter, leftOut], { opacity: 0, duration: 0.4 });
  }

  // Continue: the stream eases up to speed and stops taking on photos; the
  // blue line disappears right behind the last one, as if the train takes it
  // along, down and off the screen. The map then draws its lines in, blue first.
  // Whatever happens to the animation below, the map always comes: a hard
  // deadline, and any error goes straight there.
  const toMap = (draw) => {
    if (gone) return;
    gone = true;
    go('map', { mode: 'empty', draw });
  };
  let gone = false;
  function leave() {
    if (leaving) return toMap(false); // a second click (or the idle timer) while stuck: just go
    leaving = true;
    clearTimeout(idleTimer);
    removeIdle();
    if (reducedMotion() || !bloom) return toMap(false);
    timers.push(setTimeout(() => toMap(true), 4000));
    try {
      leaveAnimated();
    } catch (err) {
      console.error(err);
      toMap(false);
    }
  }
  function leaveAnimated() {
    bloom.drain(); // speed-up settings: CONFIG in upload-bloom.js
    cont.classList.remove('blink'); // its animation would override the fade
    gsap.to([cont, counter, leftOut], { opacity: 0, duration: 0.5 });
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
        timers.push(setTimeout(() => toMap(true), 150));
      }
    };
    followers.push(follow);
    gsap.ticker.add(follow);
    gsap.to([tealBg, scrim], { opacity: 0, duration: 1.1, delay: 0.3, ease: 'power1.inOut' });
  }
  const bumpIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(leave, IDLE_MS);
  };
  const idleEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  const removeIdle = () => idleEvents.forEach((e) => window.removeEventListener(e, bumpIdle));
  cont.addEventListener('click', leave);

  async function finish(result, demo) {
    const { photos, stats } = result;
    if (!photos.length) {
      busy = false;
      restoreIntro();
      status.textContent = '';
      title.textContent = 'NO PHOTOS FROM THE LAST 30 DAYS.';
      ask.textContent = 'TRY AGAIN, OR RIDE WITH SAMPLE PHOTOS.';
      const left = [stats.screenshots && `${stats.screenshots} screenshots`, stats.outside && `${stats.outside} older photos`, stats.unreadable && `${stats.unreadable} unreadable (HEIC on this browser?)`].filter(Boolean);
      notes.firstChild.textContent = left.length ? `Left out: ${left.join(', ')}.` : 'Nothing was selected.';
      dot.disabled = false;
      return;
    }
    setPhotos(photos, stats, { demo });
    bloom.setPhotos(photos); // after dedupe: the line repeats only these
    setCount(photos.length);
    const days = new Set(photos.map((p) => p.day)).size;
    counter.textContent += ` · ${days} DAYS`;
    if (!demo) {
      const bits = [stats.screenshots && `${stats.screenshots} screenshots`, stats.duplicates && `${stats.duplicates} near-duplicates`, stats.outside && `${stats.outside} older photos`, stats.unreadable && `${stats.unreadable} unreadable`, stats.sampled && `${stats.sampled} sampled out`].filter(Boolean);
      if (bits.length) {
        leftOut.textContent = `Left out: ${bits.join(', ')}.`;
        gsap.to(leftOut, { opacity: 0.85, duration: 0.5 });
      }
    }
    timers.push(
      setTimeout(() => {
        cont.style.visibility = 'visible';
        gsap.to(cont, { opacity: 1, duration: 0.6, onComplete: () => cont.classList.add('blink') });
        idleEvents.forEach((e) => window.addEventListener(e, bumpIdle, { passive: true }));
        bumpIdle();
      }, HOLD_MS)
    );
  }

  async function handleFiles(files) {
    if (busy || !files?.length) return;
    busy = true;
    dot.disabled = true;
    beginBloom();
    try {
      const result = await loadFiles(files, (done, total, photo) => {
        if (!photo) return;
        setCount(count + 1);
        bloom?.addPhoto(photo);
      });
      await finish(result, false);
    } catch (err) {
      console.error(err);
      busy = false;
      restoreIntro();
      dot.disabled = false;
      status.textContent = 'SOMETHING WENT WRONG READING THOSE PHOTOS.';
    }
  }

  async function startDemo() {
    if (busy) return;
    busy = true;
    beginBloom();
    const result = await loadDemo();
    // Join the line one by one, as if they were being processed.
    for (const photo of result.photos) {
      if (!bloom) return;
      setCount(count + 1);
      await bloom.addPhoto(photo);
      await new Promise((r) => timers.push(setTimeout(r, reducedMotion() ? 0 : 110)));
    }
    await finish(result, true);
  }

  input.addEventListener('change', () => handleFiles(input.files));
  if (autoDemo) startDemo();
  nav(root, { back: () => go('preview'), home: true });

  return () => {
    followers.forEach((f) => gsap.ticker.remove(f));
    bloom?.stop();
    bloom = null;
    timers.forEach(clearTimeout);
    clearTimeout(idleTimer);
    removeIdle();
  };
}
