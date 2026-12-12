// 4. Empty map, 5. line card, 9. populated map (Figma `empty map`, `local-express-*`, `populated map`).
import { gsap } from 'gsap';
import { h, s, box, bleedBox, reducedMotion, ext } from '../lib/dom.js';
import { linesSvg, extendEnds } from '../lib/lines.js';
import { LINES, STATIONS, DECOR_DOTS, MAP_BG } from '../lib/map-data.js';
import { windowDays } from '../lib/photos.js';
import { fromDayKey, mmdd, monthSpan, MONTHS } from '../lib/format.js';
import { state, go, nav } from '../main.js';
import { endRide, photoBubble, placeBubble, openMemory } from './memory-cards.js';
import { showEnding } from './ending.js';

// Order the lines draw in when arriving from the upload screen (blue first:
// it continues the line the photos just rode).
const DRAW_ORDER = ['blue', 'green', 'red', 'yellow'];
const DRAW_S = 0.95; // seconds per line

export default function map(root, { mode = 'empty', draw = false, month = null, settled = false } = {}) {
  const drawIn = draw && !reducedMotion();
  const stopDays = new Set(state.memories.map((m) => m.day));
  const ride = mode === 'populated' ? state.rides[state.train] : null;
  // Memories kept on this device (returning riders) sit on the map as photo
  // bubbles too, in every month they were kept (this ride's own stops excepted).
  const saved = new Map(state.saved.filter((m) => !(ride && m.journeyId === state.journeyId) && !(ride && stopDays.has(m.day))).map((m) => [m.day, m]));
  const hasPhotos = (k) => (state.byDay.get(k) || []).length > 0;
  const has = (k) => hasPhotos(k) || saved.has(k);
  // Both maps show one month at a time, chosen with the dropdowns.
  const allDays = [...new Set([...(state.photos.length ? windowDays() : []), ...saved.keys()])].sort();
  const photoDays = allDays.filter(has);
  const months = [...new Set(photoDays.map((k) => k.slice(0, 7)))];
  if (months.length && !months.includes(month)) {
    // Final map: the month with most of the 5 stops; empty map: the month of
    // the photos just uploaded (most photo days), or else the latest kept month.
    month = ride
      ? defaultMonth(months, (m) => state.memories.filter((x) => x.day.startsWith(m)).length)
      : defaultMonth(months, (m) => 100 * allDays.filter((k) => k.startsWith(m) && hasPhotos(k)).length + allDays.filter((k) => k.startsWith(m) && saved.has(k)).length);
  }
  const days = month ? allDays.filter((k) => k.startsWith(month)) : allDays;
  const [bx, by, bw, bh] = MAP_BG.rect;

  const linesEl = linesSvg(LINES);
  root.append(h('img.cover', { src: MAP_BG.src, alt: '', style: bleedBox(bx, by, bw, bh) }), linesEl);
  extendEnds(linesEl); // lines run on to the window's edges

  for (const d of DECOR_DOTS) root.append(h('div.dot.decor', { style: { left: `${d.x}px`, top: `${d.y}px` } }));

  // Hovering a photo day pops up a photo bubble: the same speech-bubble
  // window the final map's memories use (on both maps).
  const hoverBubble = photoBubble('');
  hoverBubble.classList.add('hover-only');
  hoverBubble.hidden = true;

  // A kept memory: its photo bubble (hover: VIEW MEMORY; click: its card).
  const savedBubbles = [];
  function savedBubble(m, st) {
    const b = photoBubble(m.src, { button: true, tint: 'VIEW MEMORY' });
    b.setAttribute('aria-label', `View your kept memory from ${mmdd(m.date)}`);
    placeBubble(b, st);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      openMemory(root, { src: m.src, date: m.date, num: `${m.i + 1}/5`, text: m.text, mine: m.mine });
    });
    savedBubbles.push(b);
  }

  // Only the days with photos get a station, spread over the map's stations in date order.
  const stationOf = stationsFor(days, has);
  days.forEach((key) => {
    const st = stationOf(key);
    if (!st) return;
    const photos = state.byDay.get(key) || [];
    const date = fromDayKey(key);
    const isStop = stopDays.has(key);
    const kept = saved.get(key);
    const any = photos.length || kept;
    const dot = h(`button.dot.station${any ? '.has' : '.empty'}${isStop ? '.stop' : ''}`, {
      type: 'button',
      style: { left: `${st.x}px`, top: `${st.y}px` },
      'aria-label': `${mmdd(date)}: ${kept ? 'a kept memory' : `${photos.length} photo${photos.length > 1 ? 's' : ''}`}`,
      tabindex: any ? '0' : '-1',
    });
    if (kept) savedBubble(kept, st);
    else if (photos.length && !(ride && isStop)) { // the ride's stops have their photo bubbles instead
      const show = () => showPhotoBubble(hoverBubble, st, photos);
      const hide = () => (hoverBubble.hidden = true);
      const mouse = (fn) => (e) => e.pointerType === 'mouse' && fn();
      dot.addEventListener('pointerenter', mouse(show));
      dot.addEventListener('pointerleave', mouse(hide));
      dot.addEventListener('focus', show);
      dot.addEventListener('blur', hide);
      // Tap (touch) toggles.
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.pointerType === 'mouse') return;
        if (!hoverBubble.hidden && hoverBubble.dataset.for === key) hide();
        else show();
      });
    }
    root.append(
      dot,
      h('div.date-label', { style: { left: `${st.lx}px`, top: `${st.ly}px` }, class: `date-label${any ? '' : ' dim'}`, text: mmdd(date) })
    );
  });

  root.append(
    month
      ? monthPicker(months, month, (m) => go('map', { mode: ride ? 'populated' : 'empty', month: m, settled: true }))
      : h('p.t-head.shadow.map-title', { text: days.length ? monthSpan(fromDayKey(days[0]), fromDayKey(days[days.length - 1])) : 'YOUR MAP IS EMPTY' })
  );
  root.append(...savedBubbles, hoverBubble);
  if (savedBubbles.length && !reducedMotion() && !settled) {
    gsap.fromTo(savedBubbles, { scale: 0 }, { scale: 1, duration: 0.45, stagger: 0.06, delay: drawIn ? DRAW_ORDER.length * DRAW_S : 0.3, ease: 'back.out(2)', clearProps: 'transform' });
  }
  // Back: from the empty map to the photos (or the cover, with none this visit); the final map only goes home.
  nav(root, { back: ride ? null : () => go(state.photos.length ? 'upload' : 'cover') });
  root.addEventListener('click', () => (hoverBubble.hidden = true));
  if (state.demo) root.append(h('p.demo-badge', { text: 'SAMPLE PHOTOS' }));

  const drawTl = drawIn ? drawMap(root, linesEl) : null;

  if (mode === 'populated' && ride) {
    const stationOfMem = (mem) => stationOf(mem.day);
    // What the ending needs to draw the map image.
    const [yy, mm] = (month || days[0]).split('-').map(Number);
    const snap = {
      month: month || days[0].slice(0, 7),
      monthLabel: `${MONTHS[mm - 1]} ${yy}`,
      stations: days.filter((k) => stationOf(k)).map((k) => ({ ...stationOf(k), date: fromDayKey(k) })),
      stationOfMem,
    };
    let ending = null;
    const openEnding = () => {
      if (ending || !root.isConnected) return;
      ending = showEnding(root, snap, { onClose: () => (ending = null) });
    };
    // First arrival: the ending fades in about 3 s after the cards are put away.
    const onSettled = settled ? null : () => gsap.delayedCall(3, openEnding);
    endRide(root, ride, stationOfMem, { settled, onSettled }, [
      h('button.btn.blink', { type: 'button', text: '[ END OF THE LINE → ]', onclick: (e) => (e.stopPropagation(), openEnding()) }),
    ]);
  } else {
    // Right edge: the sign, and the transit card peeking in. Clicking it opens the card.
    // Only once every line, station, label and the title have finished drawing in.
    // (.blink is added last: its animation would override the fade.)
    const sign = h('p.peek-sign.shadow', {}, 'NEXT TRAIN', h('br'), 'NOW BOARDING');
    // With no photos this visit (a returning rider looking at their map), the train starts from the photos.
    const peek = cardPeek(() => (state.photos.length ? lineCard(root, { fromPeek: peek }) : go('upload')));
    root.append(sign, peek);
    if (reducedMotion()) sign.classList.add('blink');
    else {
      gsap.set(sign, { opacity: 0 });
      gsap.set(peek, { x: 420 });
      const arrive = () => {
        gsap.to(peek, { x: 0, duration: 1, ease: 'power3.out' });
        gsap.to(sign, { opacity: 1, duration: 0.8, delay: 0.5, onComplete: () => { gsap.set(sign, { clearProps: 'opacity' }); sign.classList.add('blink'); } });
      };
      if (settled) {
        // Switching months: the card and sign are simply there.
        gsap.set(peek, { x: 0 });
        gsap.set(sign, { clearProps: 'opacity' });
        sign.classList.add('blink');
      } else if (drawTl) drawTl.eventCallback('onComplete', () => gsap.delayedCall(0.3, arrive));
      else gsap.delayedCall(0.6, arrive);
    }
  }

}

/** Lines draw one at a time, then stations, dates and title fade in. */
function drawMap(root, linesEl) {
  const tl = gsap.timeline();
  DRAW_ORDER.forEach((name, i) => {
    const path = linesEl.querySelector(`path[data-line="${name}"]:not([data-stub])`); // the line itself, not its edge stubs
    if (!path) return;
    const len = path.getTotalLength();
    gsap.set(path, { strokeDasharray: `${len} ${len}`, strokeDashoffset: len });
    tl.to(path, { strokeDashoffset: 0, duration: DRAW_S, ease: i ? 'power1.inOut' : 'power1.out' }, i * DRAW_S);
    const start = linesEl.querySelectorAll(`[data-line="${name}"][data-stub="start"]`);
    const end = linesEl.querySelectorAll(`[data-line="${name}"][data-stub="end"]`);
    gsap.set([...start, ...end], { opacity: 0 });
    tl.to(start, { opacity: 1, duration: 0.25 }, i * DRAW_S);
    tl.to(end, { opacity: 1, duration: 0.25 }, (i + 1) * DRAW_S - 0.1);
  });
  const stations = [...root.querySelectorAll('.dot.station')];
  const labels = [...root.querySelectorAll('.date-label')];
  const rest = [...root.querySelectorAll('.dot.decor, .map-title, .map-when, .demo-badge')];
  const t = DRAW_ORDER.length * DRAW_S - 0.3;
  tl.from(stations, { opacity: 0, scale: 0.3, duration: 0.35, stagger: 0.025, ease: 'back.out(2)', clearProps: 'transform,opacity' }, t);
  tl.from(labels, { opacity: 0, duration: 0.4, stagger: 0.025, clearProps: 'opacity' }, t + 0.1);
  tl.from(rest, { opacity: 0, duration: 0.6 }, t + 0.2);
  return tl;
}

function showPhotoBubble(el, st, photos) {
  el.querySelector('img').src = photos[0].thumb;
  el.dataset.for = photos[0].day;
  placeBubble(el, st);
  el.hidden = false;
  if (!reducedMotion()) gsap.fromTo(el, { scale: 0.2 }, { scale: 1, duration: 0.35, ease: 'back.out(2)', clearProps: 'transform' });
}

/** The month a map opens on: the highest count (latest wins a tie). */
function defaultMonth(months, count) {
  return months.reduce((a, b) => (count(b) >= count(a) ? b : a), months[months.length - 1]);
}

/**
 * Two dropdowns (month, year) in place of the title. Months and years with
 * no photos this session (you didn't use the app then) are disabled.
 */
function monthPicker(months, current, onChange) {
  const [cy, cm] = current.split('-').map(Number);
  const has = new Set(months);
  const years = [...new Set(months.map((m) => Number(m.slice(0, 4))))];
  const yearList = [];
  for (let y = Math.min(...years) - 1; y <= Math.max(...years); y++) yearList.push(y);
  const key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

  const monthSel = h('select.map-select', { 'aria-label': 'Month' });
  MONTHS.forEach((name, i) => {
    const o = h('option', { value: String(i + 1), text: name[0] + name.slice(1).toLowerCase() });
    o.disabled = !has.has(key(cy, i + 1));
    o.selected = i + 1 === cm;
    monthSel.append(o);
  });
  const yearSel = h('select.map-select', { 'aria-label': 'Year' });
  yearList.forEach((y) => {
    const o = h('option', { value: String(y), text: String(y) });
    o.disabled = !months.some((m) => m.startsWith(`${y}-`));
    o.selected = y === cy;
    yearSel.append(o);
  });
  monthSel.addEventListener('change', () => onChange(key(cy, Number(monthSel.value))));
  yearSel.addEventListener('change', () => {
    const y = Number(yearSel.value);
    // Keep the month if that year has it, otherwise its latest month with photos.
    const inYear = months.filter((m) => m.startsWith(`${y}-`));
    onChange(has.has(key(y, cm)) ? key(y, cm) : inYear[inYear.length - 1]);
  });
  return h('div.map-when', {}, monthSel, yearSel);
}


/**
 * 5. Transit card (Figma `local-express-front` 59:3264 → `local-express-back` 59:3378).
 * It slides up over the blurred map, then flips to show the two lines.
 * Card at (187, 147), 898 × 495; everything inside is in card coordinates.
 */
const CARD = { x: 187, y: 147, w: 898, h: 495 };
// The card peeking in from the right edge of the empty map (centre, scale, tilt).
const PEEK = { cx: 1318, cy: 380, scale: 0.5, rotate: -8 };

/** A small copy of the card's front, half off the right edge. */
function cardPeek(onOpen) {
  const face = h(
    'div.peek-face',
    {},
    h('img.card-photo', { src: '/media/figma/card-photo.webp', alt: '' }),
    h('p.card-q', { text: 'WHICH TRAIN DO YOU FEEL LIKE TAKING TODAY?' }),
    h('div.card-stripe')
  );
  const btn = h(
    'button.card-peek',
    {
      type: 'button',
      'aria-label': 'Take a train: open the transit card',
      style: {
        left: `calc(${PEEK.cx - CARD.w / 2}px + var(--ext, 0px))`, // pinned to the window's right edge
        top: `${PEEK.cy - CARD.h / 2}px`,
        width: `${CARD.w}px`,
        height: `${CARD.h}px`,
      },
      onclick: onOpen,
    },
    face
  );
  gsap.set(btn, { scale: PEEK.scale, rotation: PEEK.rotate });
  return btn;
}
const CARD_LINES = {
  local: { name: 'card-local', tex: '/media/figma/card-tex-local.webp', img: [-591, -96, 1410, 940], at: [0, 0], d: 'M0 158H356C367.046 158 376 149.046 376 138V0' },
  express: {
    name: 'card-express',
    tex: '/media/figma/card-tex-express.webp',
    img: [-134.32, -108.46, 1103.075, 735.473],
    at: [162, 0],
    d: 'M10 0V251.185C10 262.231 18.954 271.185 30 271.185H526C537.046 271.185 546 280.139 546 291.185V492',
  },
};

export function lineCard(root, { onPick, fromPeek = null } = {}) {
  const motion = !reducedMotion();
  let picked = false;
  const close = () => {
    if (picked) return;
    window.removeEventListener('keydown', onKey);
    const done = () => {
      overlay.remove();
      if (fromPeek) fromPeek.style.visibility = '';
    };
    if (!motion) return done();
    if (fromPeek) {
      gsap.to(card, {
        x: PEEK.cx + ext() - (CARD.x + CARD.w / 2),
        y: PEEK.cy - (CARD.y + CARD.h / 2),
        scale: PEEK.scale,
        rotationX: 0,
        rotationY: 0,
        rotationZ: PEEK.rotate,
        duration: 0.6,
        ease: 'power3.inOut',
      });
      gsap.to(inner, { rotationY: 0, duration: 0.6 });
      gsap.to(overlay, { opacity: 0, duration: 0.6, onComplete: done });
      return;
    }
    gsap.to(card, { y: 700, duration: 0.5, ease: 'power2.in' });
    gsap.to(overlay, { opacity: 0, duration: 0.5, onComplete: done });
  };
  const pick = (train) => {
    if (picked) return;
    picked = true;
    window.removeEventListener('keydown', onKey);
    const go2 = () => {
      overlay.remove();
      if (onPick) return onPick(train);
      go('picker', { train });
    };
    if (!motion) return go2();
    back.classList.add(`chose-${train}`);
    gsap.to(card, { scale: 1.04, duration: 0.25, yoyo: true, repeat: 1, onComplete: () => gsap.to(overlay, { opacity: 0, duration: 0.35, onComplete: go2 }) });
  };

  // Front: photo, question, magnetic stripe, FLIP >.
  const stripe = () => h('div.card-stripe');
  const flipBtn = h('button.card-flip', { type: 'button', text: 'FLIP >', onclick: (e) => flip(e.detail === 0) }); // detail 0 = keyboard
  const front = h(
    'div.card-face.card-front',
    {},
    h('img.card-photo', { src: '/media/figma/card-photo.webp', alt: '' }),
    h('p.card-q', { text: 'WHICH TRAIN DO YOU FEEL LIKE TAKING TODAY?' }),
    stripe(),
    flipBtn
  );

  // Back: the two lines; each ends in a white stop with its name.
  const lines = linesSvg([CARD_LINES.local, CARD_LINES.express], { className: 'card-lines', width: CARD.w, height: CARD.h });
  const stop = (train, label, dot, text) =>
    h(
      `button.card-stop.card-stop-${train}`,
      {
        type: 'button',
        'aria-label': train === 'local' ? 'Local: every stop, no timer, you write each memory yourself' : 'Express: 15 seconds a stop, the AI can write it for you',
        onclick: () => pick(train),
        onpointerenter: () => back.classList.add(`hover-${train}`),
        onpointerleave: () => back.classList.remove(`hover-${train}`),
        onfocus: (e) => e.target.matches(':focus-visible') && back.classList.add(`hover-${train}`), // keyboard only
        onblur: () => back.classList.remove(`hover-${train}`),
      },
      h('img.card-dot', { src: '/media/figma/card-dot.svg', alt: '', style: { left: `${dot[0] - label[0]}px`, top: `${dot[1] - label[1]}px` } }),
      h('span', { text, style: { left: `${text === 'LOCAL' ? 54 : 41}px` } }) // Figma: LOCAL at (394,146), EXPRESS at (715,241)
    );
  const localBtn = stop('local', [340, 128], [356, 138], 'LOCAL');
  const expressBtn = stop('express', [674, 226], [690, 266], 'EXPRESS');
  const back = h('div.card-face.card-back', {}, h('img.card-photo', { src: '/media/figma/card-photo.webp', alt: '' }), lines, localBtn, expressBtn, stripe());

  const inner = h('div.card-inner', {}, front, back);
  const card = h('div.card3d', { tabindex: '-1', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Which train do you feel like taking today?', style: { left: `calc(${CARD.x}px + var(--ext, 0px))`, top: `${CARD.y}px`, width: `${CARD.w}px`, height: `${CARD.h}px` } }, inner);
  const overlay = h('div.overlay.card-overlay', { onclick: (e) => e.target === overlay && close() }, card);
  root.append(overlay);

  // Clicking a line on the back works too (not just its stop).
  lines.querySelectorAll('path').forEach((p) => {
    const train = p.dataset.line === 'card-local' ? 'local' : 'express';
    p.style.pointerEvents = 'stroke';
    p.style.cursor = 'pointer';
    p.addEventListener('click', () => flipped && pick(train));
    p.addEventListener('pointerenter', () => back.classList.add(`hover-${train}`));
    p.addEventListener('pointerleave', () => back.classList.remove(`hover-${train}`));
  });

  let flipped = false;
  function flip(viaKeyboard = false) {
    if (flipped) return;
    // Keyboard users land on LOCAL; with a mouse, focus stays on the card so nothing lights up.
    const focusNext = () => (viaKeyboard ? localBtn : card).focus({ preventScroll: true });
    flipped = true;
    card.classList.add('flipped');
    front.inert = true;
    back.inert = false;
    card.focus({ preventScroll: true }); // off the front before it goes inert
    if (motion) gsap.to(inner, { rotationY: 180, duration: 0.9, ease: 'power3.inOut', onComplete: focusNext });
    else {
      gsap.set(inner, { rotationY: 180 });
      focusNext();
    }
  }
  back.inert = true; // not reachable until the card is flipped
  // The whole front is a flip target, not just the words.
  front.addEventListener('click', (e) => e.target !== flipBtn && flip(false));
  const onKey = (e) => e.key === 'Escape' && close();
  window.addEventListener('keydown', onKey);

  // Tilts slightly toward the cursor.
  const tilt = { x: 0, y: 0 };
  const applyTilt = () => gsap.set(card, { rotationX: tilt.y, rotationY: tilt.x });
  const tiltTo = motion ? gsap.quickTo(tilt, 'x', { duration: 0.6, ease: 'power3.out', onUpdate: applyTilt }) : null;
  const tiltY = motion ? gsap.quickTo(tilt, 'y', { duration: 0.6, ease: 'power3.out', onUpdate: applyTilt }) : null;
  if (motion) {
    overlay.addEventListener('pointermove', (e) => {
      const r = overlay.getBoundingClientRect();
      tiltTo(((e.clientX - r.left) / r.width - 0.5) * 10);
      tiltY(-((e.clientY - r.top) / r.height - 0.5) * 8);
    });
    gsap.from(overlay, { opacity: 0, duration: 0.45 });
    const focusFlip = () => flipBtn.focus({ preventScroll: true });
    if (fromPeek) {
      // Pulled out from where it was peeking.
      fromPeek.style.visibility = 'hidden';
      gsap.from(card, {
        x: PEEK.cx + ext() - (CARD.x + CARD.w / 2),
        y: PEEK.cy - (CARD.y + CARD.h / 2),
        scale: PEEK.scale,
        rotationZ: PEEK.rotate,
        duration: 0.85,
        ease: 'power3.inOut',
        onComplete: focusFlip,
      });
    } else gsap.from(card, { y: 720, duration: 0.85, ease: 'power3.out', onComplete: focusFlip });
  } else flipBtn.focus({ preventScroll: true });
  return overlay;
}

/** 9. Populated map: the 5 stops get photo windows and the kept captions. */
/** day key → station {x, y, lx, ly}, or null for a day with no photos. */
function stationsFor(days, has) {
  const photoDays = days.filter(has);
  const n = photoDays.length;
  const last = STATIONS.length - 1;
  const at = new Map(photoDays.map((k, j) => [k, STATIONS[n === 1 ? Math.round(last / 2) : Math.round((j * last) / (n - 1))]]));
  return (key) => at.get(key) || null;
}
