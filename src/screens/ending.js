// "End of the line" (Figma 77:1165): two cards over the blurred map. The
// end-of-the-line card is a train car (sunset footage through its windows)
// with the ride's numbers and what's next; behind it lies the about card, the
// same one the ⓘ opens. Click the card at the back and it comes to the front,
// putting the other one behind it.
import { gsap } from 'gsap';
import { h, footage, reducedMotion } from '../lib/dom.js';
import { state, go, startRide, refreshSaved } from '../main.js';
import { liveCallsUsed } from '../lib/ai.js';
import { renderMapPng } from '../lib/map-png.js';
import { aboutCard, dataCard, ABOUT } from './info-card.js';
import { pile } from '../lib/pile.js';
import { consent, setConsent, saveJourney, persist, spaceLow, listJourneys, deleteJourney, isIPhone, isStandalone, rideStats, downloadBlob } from '../lib/archive.js';

const F = '/media/figma';
const LOCAL_ESTIMATE_MS_PER_MEMORY = 2 * 60 * 1000; // when there's no local ride to compare with
const CALLS_PER_SESSION = 5;
// Both cards are 761.325 × 419.661 (the about card at 0.8478), rotated about their centres.
const CARD = { w: 761.325, h: 419.661 };
const END_AT = { cx: 500.85, cy: 296.88, rot: -7.36 };
const ABOUT_AT = { cx: 782.85, cy: 497.88, rot: 4.79 };
// Not in Figma: YOUR DATA, under both, peeking out at the bottom left.
const DATA_AT = { cx: 430, cy: 560, rot: -2.5 };

const pad = (n) => String(n).padStart(2, '0');
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`);

/** "Time Spent: 0:49 s" (local) or "Time Saved: 9 min" (express, against local). */
export function timeLine(ride) {
  const mine = rideStats(ride).seconds;
  if (ride.train === 'local') return `Time Spent: ${clock(mine)} ${mine < 60 ? 's' : 'min'}`;
  const local = state.rides.local;
  const ref = local?.endedAt ? rideStats(local).seconds : (LOCAL_ESTIMATE_MS_PER_MEMORY * ride.stops.length) / 1000;
  const saved = Math.max(0, Math.round(ref - mine));
  return `Time Saved: ${saved >= 60 ? `${Math.round(saved / 60)} min` : `${saved} s`}`;
}

/**
 * root: the map screen. snap: { month, monthLabel, stations, stationOfMem }.
 * Returns { close }.
 */
export function showEnding(root, snap, { onClose } = {}) {
  const motion = !reducedMotion();
  const ride = state.rides[state.train];
  const { keptMine, keptAI } = rideStats(ride);
  const other = ride.train === 'local' ? 'express' : 'local';

  // One PNG per showing, shared by SAVE YOUR MAP and the archive.
  let png = null;
  const mapPng = () =>
    (png ||= renderMapPng({ monthLabel: snap.monthLabel, stations: snap.stations, memories: state.memories, ride, stationOfMem: snap.stationOfMem }));

  /* ---------- the end-of-the-line card ---------- */
  const btn = (text, onclick, label) => h('button.end-btn', { type: 'button', text, onclick, 'aria-label': label || null });
  const soldOut = !state.demo && liveCallsUsed() >= CALLS_PER_SESSION; // a new train needs 5 new descriptions
  const newTrain = soldOut
    ? btn('[SOLD OUT TODAY]', () => (close(true), go('upload', { autoDemo: true })), 'The express is sold out for today. Ride with sample photos?')
    : btn('[TAKE A NEW TRAIN]', async () => {
        // If this journey is being kept, wait for it so the map shows it.
        newTrain.disabled = true;
        await Promise.race([saving, new Promise((r) => setTimeout(r, 4000))]).catch(() => {});
        close(true);
        state.memories = [];
        state.aiResults = [];
        state.rides = {};
        state.journeyId = null;
        go('map', { mode: 'empty' });
      });
  // The other train on the same 5 stops; once both have run, it shows that ride's map.
  const otherDone = !!state.rides[other]?.endedAt;
  const otherBtn = btn(`[RIDE THE ${other.toUpperCase()} VER]`, () => {
    close(true);
    if (otherDone) {
      state.train = other;
      return go('map', { mode: 'populated', month: snap.month, settled: true });
    }
    startRide(other);
    go('ride', { stop: 0 });
  }, otherDone ? `See the ${other} ride's map` : `Ride the ${other} train on the same 5 memories`);
  const saveBtn = btn('[SAVE YOUR MAP]', async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = '[DRAWING…]';
    try {
      downloadBlob(await mapPng(), `train-of-thought-${snap.month}.png`);
      saveBtn.textContent = '[MAP SAVED ✓]';
    } catch {
      saveBtn.textContent = "[COULDN'T SAVE]";
    }
    saveBtn.disabled = false;
  });

  const endFace = h(
    'div.end-face',
    { role: 'group', 'aria-label': 'End of the line' },
    h('img.end-bg', { src: `${F}/card-subway.webp`, alt: '' }),
    footage('leaves', [0, 0, 0, 0], { left: '-45.65px', top: '-26.62px', width: '832.825px', height: '468.464px', rotate: '1.27deg' }),
    h('div.end-band'),
    h('img.end-car.a', { src: `${F}/end-car-a.webp`, alt: '' }),
    h('img.end-car.b', { src: `${F}/end-car-b.webp`, alt: '' }),
    h('h2.end-title', { text: 'END OF THE LINE' }),
    h('p.end-time', { text: timeLine(ride) }),
    h('p.end-words', {}, `Your memories saved: ${keptMine}`, h('br'), `AI memories saved: ${keptAI}`),
    h('div.end-btns', {}, newTrain, otherBtn, saveBtn)
  );
  const endCard = h('div.end-card', {}, endFace);

  /* ---------- the about card (the ⓘ one), at 0.8478 ---------- */
  const about = aboutCard();
  about.el.style.transform = `scale(${CARD.w / ABOUT.w})`;
  about.el.style.transformOrigin = '0 0';
  const aboutWrap = h('div.end-card.end-about', {}, about.el);

  const place = (el, at) => Object.assign(el.style, { left: `${at.cx - CARD.w / 2}px`, top: `${at.cy - CARD.h / 2}px`, width: `${CARD.w}px`, height: `${CARD.h}px`, rotate: `${at.rot}deg` });
  place(endCard, END_AT);
  place(aboutWrap, ABOUT_AT);

  // Front and back: whichever card is clicked at the back comes forward.
  const cards = pile([endCard, aboutWrap]);
  // YOUR DATA: a third card at the back, once something is kept on this device.
  let dataWrap = null;
  const addDataCard = () => {
    if (dataWrap) return;
    const data = dataCard();
    data.el.style.transform = `scale(${CARD.w / ABOUT.w})`;
    data.el.style.transformOrigin = '0 0';
    dataWrap = h('div.end-card.end-data', {}, data.el);
    place(dataWrap, DATA_AT);
    stageBox.prepend(dataWrap);
    cards.add(dataWrap);
    if (motion) dataWrap.animate([{ translate: '0 500px' }, { translate: '0 0' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' });
  };
  listJourneys().then((js) => js.length && addDataCard());

  /* ---------- keep this journey on this device (below the cards) ---------- */
  const keep = h('div.end-keep', { 'aria-live': 'polite' });
  let saving = Promise.resolve();

  const backBtn = h('button.nav-btn.end-back', { type: 'button', text: '← BACK TO THE MAP', onclick: () => close() });
  const stageBox = h('div.end-stage', {}, aboutWrap, endCard, keep, cards.keyBtn);
  const overlay = h('div.overlay.card-overlay.end-overlay', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'End of the line' }, backBtn, stageBox);
  overlay.addEventListener('click', (e) => (e.target === overlay || e.target === stageBox) && close());
  root.append(overlay);
  requestAnimationFrame(() => overlay.classList.add('shown'));
  if (motion) {
    gsap.from(endCard, { y: 500, rotate: END_AT.rot - 8, duration: 0.9, ease: 'power3.out' });
    gsap.from(aboutWrap, { y: 560, rotate: ABOUT_AT.rot + 8, duration: 0.9, delay: 0.12, ease: 'power3.out' });
  }
  newTrain.focus({ preventScroll: true });

  const onKey = (e) => e.key === 'Escape' && !document.querySelector('.info-overlay') && close();
  window.addEventListener('keydown', onKey);
  function close(instant = false) {
    window.removeEventListener('keydown', onKey);
    if (instant) overlay.remove();
    else {
      overlay.classList.remove('shown');
      setTimeout(() => overlay.remove(), 450);
    }
    onClose?.();
  }

  const save = async () => {
    if (ride.archived) {
      keep.replaceChildren(h('p.end-saved', { text: 'Saved on this device ✓' }));
      return;
    }
    keep.replaceChildren(h('p.end-saved', { text: 'Saving on this device…' }));
    try {
      if (await spaceLow()) offerCleanup();
      const blob = await mapPng().catch(() => null);
      await saveJourney({ id: state.journeyId, month: snap.month, memories: state.memories, aiResults: state.aiResults, rides: state.rides, latest: ride.train, mapPng: blob });
      ride.archived = true;
      await refreshSaved();
      keep.replaceChildren(h('p.end-saved', { text: 'Saved on this device ✓' }));
      addDataCard();
      if (isIPhone() && !isStandalone()) keep.append(h('p.end-tip', { text: 'Tip: Add to Home Screen to keep your journeys safe.' }));
    } catch {
      keep.replaceChildren(h('p.end-saved', { text: "Couldn't save on this device (it may be out of space, or in private browsing)." }));
    }
  };
  const offerCleanup = async () => {
    const js = await listJourneys();
    if (!js.length) return;
    const del = h('button.link', { type: 'button', text: 'Delete the oldest journey' });
    del.addEventListener('click', async () => {
      await deleteJourney(js[0].id).catch(() => {});
      del.replaceWith(h('span', { text: 'Deleted.' }));
    });
    keep.append(h('p.end-tip', {}, 'Space is low on this device. ', del));
  };

  const answer = consent();
  if (answer === 'yes') saving = save();
  else if (answer !== 'no') {
    const yes = h('button.end-keep-btn', { type: 'button', text: '[ KEEP IT ]' });
    const no = h('button.end-keep-btn', { type: 'button', text: '[ NO THANKS ]' });
    keep.append(
      h('p.end-consent', {}, h('strong', { text: 'Keep this journey on this device? ' }), 'Your 5 memories, the words you kept, and your map stay in this browser only. Nothing is uploaded. ', yes, no)
    );
    yes.addEventListener('click', async () => {
      setConsent('yes');
      saving = persist().then(save);
    });
    no.addEventListener('click', () => {
      setConsent('no');
      keep.replaceChildren();
    });
  }

  return { close };
}
