import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/700.css';
import './styles/main.css';

import { h } from './lib/dom.js';
import { groupByDay } from './lib/photos.js';
import { clearAiCache } from './lib/ai.js';
import cover from './screens/cover.js';
import preview from './screens/preview.js';
import upload from './screens/upload.js';
import map from './screens/map.js';
import picker from './screens/picker.js';
import ride from './screens/ride.js';
import chooser from './screens/chooser.js';
import { mountInfoButton, closeInfo } from './screens/info-card.js';
import { listJourneys } from './lib/archive.js';
import { setPaused } from './lib/pause.js';

const stage = document.getElementById('stage');
const screens = { cover, preview, upload, map, picker, ride, chooser };

/** The one state object. Photos stay in memory only. */
export const state = {
  demo: false,
  photos: [],
  byDay: new Map(),
  stats: null,
  memories: [], // 5 stops, fixed for "ride the other train"
  aiResults: [], // per stop: Promise<{text, prompt, error}>
  train: null, // 'local' | 'express'
  rides: {}, // { local: Ride, express: Ride }
  journeyId: null, // the 5 memories' id in the on-device archive (if kept)
  saved: [], // memories kept on this device, one per day (latest wins): { journeyId, i, day, date, src, text, mine }
  soldOut: false,
};

export function setPhotos(photos, stats, { demo = false } = {}) {
  state.photos = photos;
  state.byDay = groupByDay(photos);
  state.stats = stats;
  state.demo = demo;
  state.memories = [];
  state.aiResults = [];
  state.rides = {};
  clearAiCache();
}

/** Start a ride on the current 5 stops. */
export function startRide(train) {
  state.train = train;
  state.rides[train] = {
    train,
    startedAt: performance.now(),
    endedAt: null,
    stops: state.memories.map(() => ({ mine: '', aiShown: false, chosen: null, ms: 0, enteredAt: 0, leftWithMs: 0 })),
    route: [],
  };
  return state.rides[train];
}

export const currentRide = () => state.rides[state.train];

/** Reload the memories kept on this device (after saving or forgetting). */
export async function refreshSaved() {
  const journeys = await listJourneys();
  const byDay = new Map();
  for (const j of journeys) {
    j.memories.forEach((m, i) => {
      const date = new Date(m.date);
      byDay.set(m.day, {
        journeyId: j.id,
        i,
        day: m.day,
        date,
        src: URL.createObjectURL(m.keyPhoto),
        text: m.kept === 'mine' ? m.yours : m.ai,
        mine: m.kept === 'mine',
      });
    });
  }
  state.saved = [...byDay.values()];
  return state.saved;
}
document.addEventListener('tot:archive-changed', () => refreshSaved());

let cleanup = null;
let current = null;

export function go(name, params = {}) {
  closeInfo();
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  stage.replaceChildren();
  stage.dataset.screen = name;
  current = name;
  const screen = h('div.screen', { 'data-screen': name });
  stage.append(screen);
  cleanup = screens[name](screen, params);
  window.scrollTo(0, 0);
}

export const currentScreen = () => current;

/**
 * Top-left "← BACK" / "HOME" (Geist). back: a function, or omitted for none.
 * Returns the bar, so a screen can hide it during a transition.
 */
export function nav(root, { back = null, home = true, myMap = false } = {}) {
  const bar = h('nav.nav-bar', { 'aria-label': 'Navigation' });
  if (back) bar.append(h('button.nav-btn', { type: 'button', text: '← BACK', onclick: back }));
  if (home) bar.append(h('button.nav-btn', { type: 'button', text: 'HOME', 'aria-label': 'Home: back to the cover', onclick: () => go('cover') }));
  if (myMap) bar.append(h('button.nav-btn.my-map', { type: 'button', text: 'MY MAP', onclick: () => leaveRide(() => go('map', { mode: 'empty' })) }));
  root.append(bar);
  return bar;
}

/**
 * Leaving in the middle of a ride: a warning first (the countdown holds while
 * it's up). onLeave runs if the person goes anyway.
 */
export function leaveRide(onLeave) {
  if (stage.querySelector('.leave-overlay')) return;
  const screen = stage.querySelector('.screen');
  const returnTo = document.activeElement;
  // Same card as the about card (898×495): subway photo, words above, black band.
  const stay = h('button.leave-btn', { type: 'button', text: '[ KEEP RIDING ]' });
  const leave = h('button.leave-btn', { type: 'button', text: '[ GO TO MY MAP ]' });
  const card = h(
    'div.card3d.info-card.leave-card',
    {
      role: 'alertdialog',
      'aria-modal': 'true',
      'aria-labelledby': 'leave-title',
      'aria-describedby': 'leave-text',
      style: { left: 'calc(191px + var(--ext, 0px))', top: '168px', width: '898px', height: '495px' },
    },
    h(
      'div.card-inner',
      {},
      h(
        'div.card-face.mc-face.info-face',
        {},
        h('img.mc-bg', { src: '/media/figma/card-subway.webp', alt: '' }),
        h('div.info-body.leave-body', { id: 'leave-text' }, h('p', { text: 'Your memories from this ride will not be saved.' }), h('p', { text: 'Go back to your map, or keep riding.' })),
        h('div.mc-band.wide'),
        h('h2.info-band', { id: 'leave-title', text: 'LEAVE THIS RIDE?' }),
        h('div.leave-btns', {}, leave, stay)
      )
    )
  );
  const overlay = h('div.info-overlay.leave-overlay', {}, card);
  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    overlay.remove();
    if (screen) screen.inert = false;
    setPaused(false);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      returnTo?.focus?.({ preventScroll: true });
    }
  };
  stay.addEventListener('click', () => (close(), returnTo?.focus?.({ preventScroll: true })));
  leave.addEventListener('click', () => (close(), onLeave()));
  overlay.addEventListener('click', (e) => e.target === overlay && (close(), returnTo?.focus?.({ preventScroll: true })));
  stage.append(overlay);
  requestAnimationFrame(() => overlay.classList.add('shown'));
  if (screen) screen.inert = true;
  setPaused(true);
  window.addEventListener('keydown', onKey, true);
  stay.focus({ preventScroll: true });
}

/** "THE EXPRESS IS SOLD OUT FOR TODAY" → offer the sample photos. */
export function soldOut() {
  if (state.soldOut) return;
  state.soldOut = true;
  const banner = h(
    'div.soldout',
    { role: 'alert' },
    h('p', { text: 'THE EXPRESS IS SOLD OUT FOR TODAY. RIDE WITH SAMPLE PHOTOS?' }),
    h('button.btn', { type: 'button', text: '[ RIDE WITH SAMPLE PHOTOS → ]', onclick: () => {
      banner.remove();
      state.soldOut = false;
      go('upload', { autoDemo: true });
    } })
  );
  stage.append(banner);
}

// Fixed 1280×832 stage, scaled to fit and letterboxed.
// The stage keeps its 1280×832 layout and scale; when the window is wider,
// --ext is the extra width on each side (in stage px), which full-bleed
// layers (footage, backgrounds, train, lines, overlays) extend into.
function fit() {
  const s = Math.min(window.innerWidth / 1280, window.innerHeight / 832);
  stage.style.setProperty('--scale', s);
  const ext = Math.max(0, Math.ceil((window.innerWidth / s - 1280) / 2));
  stage.style.setProperty('--ext', `${ext}px`);
  // The stage box itself widens (screens stay 1280 wide, centred in it), so
  // whatever shows at the sides can also be clicked.
  stage.style.width = `${1280 + 2 * ext}px`;
  stage.style.transform = `translate(-50%, -50%) scale(${s})`;
}
window.addEventListener('resize', fit);
window.visualViewport?.addEventListener('resize', fit);
fit();

mountInfoButton();
refreshSaved();
go('cover');
