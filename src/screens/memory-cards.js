// End of a ride (Figma 76:306 map with photo bubbles; 77:719 summary card;
// 77:944 / 77:942 memory card front and back).
//
// The 5 photos pop up in speech-bubble windows over their stations, then a
// stack of cards is pulled up: a summary (how much was the person's own and
// how much the AI's), then one card per memory, photo on the front, the kept
// words and who wrote them on the back. After the last card the bubbles pop
// up again and stay: hover one to lift it, click it to open its card.
import { gsap } from 'gsap';
import { h, reducedMotion, ext } from '../lib/dom.js';
import { linesSvg } from '../lib/lines.js';
import { mmdd, wordCount } from '../lib/format.js';
import { state } from '../main.js';

const F = '/media/figma';
const CARD = { x: 191, y: 168, w: 898, h: 495 };
// The summary card waiting at the right edge (Figma 76:414: 779 wide at 1190, 136).
const PEEK = { x: 1190, y: 136, scale: 779 / 898 };
const BUBBLE = { w: 164, h: 157.699, tip: 80.85 }; // tip = x of the tail's point

// Summary card lines (Figma 77:726, 77:729), textured like the map's.
const SUM_LINES = [
  { name: 'sum-a', tex: `${F}/sum-tex-a.webp`, img: [-483.19, -134.53, 1198.945, 799.297], at: [0, 0], d: 'M0 112H362.507C374.112 112 383.519 102.592 383.519 90.9873V0' },
  {
    name: 'sum-b',
    tex: `${F}/sum-tex-b.webp`,
    img: [-118.32, -108.46, 1103.075, 735.473],
    at: [178, 0],
    d: 'M10 0V251.185C10 262.231 18.9543 271.185 30 271.185H526C537.046 271.185 546 280.139 546 291.185V492',
  },
];

/**
 * root: the map screen. ride: the finished ride. stationOf(mem) → {x, y}.
 * actions: extra buttons for the bottom of the map.
 */
/** A speech-bubble photo window (Figma 76:572); place it with placeBubble. */
export function photoBubble(src, { button = false, tint = '' } = {}) {
  return h(
    `${button ? 'button' : 'div'}.mem-bubble`,
    button ? { type: 'button' } : {},
    h('span.mb-mask', {}, h('img', { src, alt: '' }), tint && h('span.mb-tint', { text: tint }))
  );
}

/** Tail on the station; near the top edge it hangs below instead. */
export function placeBubble(el, st) {
  const below = st.y - BUBBLE.h < 70;
  el.classList.toggle('below', below);
  el.style.left = `${st.x - BUBBLE.tip}px`;
  el.style.top = `${below ? st.y : st.y - BUBBLE.h}px`;
}

export function endRide(root, ride, stationOf, { settled = false, onSettled = null } = {}, actions = []) {
  const motion = !reducedMotion() && !settled;
  const mems = state.memories;

  // Photo bubbles for the memories in this month, tail on the station.
  // Hover: a tint saying VIEW MEMORY; click: its card.
  const bubbles = [];
  mems.forEach((mem, i) => {
    const st = stationOf(mem);
    if (!st) return;
    const b = photoBubble(mem.key.display || mem.key.thumb, { button: true, tint: 'VIEW MEMORY' });
    b.setAttribute('aria-label', `View memory ${i + 1}, ${mmdd(mem.date)}`);
    placeBubble(b, st);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      openStack(root, [memCard(ride, i)], { single: true });
    });
    root.append(b);
    bubbles.push(b);
  });
  const popIn = (delay = 0) =>
    motion && bubbles.length
      ? gsap.fromTo(bubbles, { scale: 0 }, { scale: 1, duration: 0.45, stagger: 0.1, delay, ease: 'back.out(2)', clearProps: 'transform' })
      : null;
  const popOut = () => (motion && bubbles.length ? gsap.to(bubbles, { scale: 0, duration: 0.25, stagger: 0.04, ease: 'power2.in' }) : null);

  // Bottom of the map: what's next.
  const bar = h('div.end-actions', {}, ...actions);
  // The summary waits at the right edge once the tour is over; click to reopen it.
  const peek = h(
    'button.sum-peek',
    { type: 'button', 'aria-label': 'Open the summary card', style: { left: `calc(${PEEK.x}px + var(--ext, 0px))`, top: `${PEEK.y}px` } },
    summaryFace(ride, { peek: true })
  );
  peek.addEventListener('click', (e) => {
    e.stopPropagation();
    openStack(root, [summaryCard(ride)], { single: true, fromPeek: peek });
  });
  bar.hidden = true;
  peek.hidden = true;
  root.append(bar, peek);

  const settle = () => {
    bar.hidden = false;
    peek.hidden = false;
    popIn(0.15);
    onSettled?.();
    if (motion) {
      gsap.from(peek, { x: 500, duration: 0.8, delay: 0.6, ease: 'power3.out' });
      gsap.from(bar, { opacity: 0, duration: 0.6, delay: 0.9 });
    }
  };

  // Switching months: straight to the settled map.
  if (settled) return settle();

  // The tour: bubbles pop, then the whole stack is pulled up over the map.
  const cards = [summaryCard(ride), ...mems.map((_, i) => memCard(ride, i))];
  if (!motion) return openStack(root, cards, { onDone: settle });
  popIn(0.3);
  gsap.delayedCall(0.3 + 0.1 * mems.length + 1.1, () => {
    popOut();
    openStack(root, cards, { onDone: settle, fromRight: true });
  });
}

/** Cards on top of each other over a blurred map; the top one is "live". */
function openStack(root, cards, { onDone, single = false, fromPeek = null, fromRight = false } = {}) {
  const motion = !reducedMotion();
  const overlay = h('div.overlay.card-overlay.stack-overlay', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Your memories' });
  const stack = h('div.mem-stack', { style: { left: `calc(${CARD.x}px + var(--ext, 0px))`, top: `${CARD.y}px`, width: `${CARD.w}px`, height: `${CARD.h}px` } });
  overlay.append(stack);
  // Last in the DOM = on top; cards[0] is on top.
  [...cards].reverse().forEach((c) => stack.append(c.el));
  root.append(overlay);
  if (fromPeek) fromPeek.style.visibility = 'hidden';

  let top = 0;
  let busy = false;
  // Cards under the top one fan out a little so the stack reads as a stack.
  const restack = (animate) => {
    cards.forEach((c, k) => {
      const depth = k - top;
      if (depth < 0) return;
      c.setLive(depth === 0);
      const v = { x: depth * 14, y: depth * -10, rotation: depth ? (depth % 2 ? 2.2 : -1.6) * Math.min(depth, 3) * 0.6 : 0, opacity: depth > 3 ? 0 : 1 };
      if (animate && motion) gsap.to(c.el, { ...v, duration: 0.45, ease: 'power2.out' });
      else gsap.set(c.el, v);
    });
    cards[top]?.focus();
  };
  restack(false);

  const finish = () => {
    window.removeEventListener('keydown', onKey);
    const done = () => {
      overlay.remove();
      if (fromPeek) fromPeek.style.visibility = '';
      onDone?.();
    };
    if (!motion) return done();
    if (fromPeek) {
      gsap.to(stack, { x: PEEK.x + ext() - CARD.x, y: PEEK.y - CARD.y, scale: PEEK.scale, transformOrigin: '0 0', duration: 0.5, ease: 'power3.inOut' });
      gsap.to(overlay, { opacity: 0, duration: 0.5, onComplete: done });
      return;
    }
    gsap.to(overlay, { opacity: 0, duration: 0.45, onComplete: done });
  };

  // Throw the top card off to the left; the next one comes up.
  const next = () => {
    if (busy) return;
    if (top >= cards.length - 1) {
      if (motion && !single) {
        busy = true;
        gsap.to(cards[top].el, { x: -1300, rotation: -10, duration: 0.5, ease: 'power2.in', onComplete: finish });
      } else finish();
      return;
    }
    const gone = cards[top];
    top++;
    if (!motion) {
      gone.el.remove();
      return restack(false);
    }
    busy = true;
    gsap.to(gone.el, {
      x: -1300,
      rotation: -10,
      duration: 0.5,
      ease: 'power2.in',
      onComplete: () => {
        gone.el.remove();
        busy = false;
      },
    });
    restack(true);
  };
  cards.forEach((c, k) => c.bind({ next, last: k === cards.length - 1, single }));

  // Esc / clicking outside closes a single card; the tour goes on with Enter/→.
  const onKey = (e) => {
    if (e.key === 'Escape' && single) finish();
    if (e.key === 'ArrowRight' && !single) cards[top].advance();
  };
  window.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => e.target === overlay && single && finish());

  if (!motion) return;
  gsap.from(overlay, { opacity: 0, duration: 0.4 });
  if (fromPeek) {
    gsap.from(stack, { x: PEEK.x + ext() - CARD.x, y: PEEK.y - CARD.y, scale: PEEK.scale, transformOrigin: '0 0', duration: 0.6, ease: 'power3.out' });
  } else if (fromRight) {
    // Pulled in from where it peeks on the right edge.
    gsap.from(stack, { x: PEEK.x + ext() - CARD.x + 120, y: PEEK.y - CARD.y, scale: PEEK.scale, rotation: 6, transformOrigin: '0 0', duration: 0.9, ease: 'power3.out' });
  } else {
    gsap.from(stack, { y: 80, scale: 0.9, duration: 0.45, ease: 'back.out(1.4)' });
  }
}

/* ---------- the cards ---------- */

const bg = () => h('img.mc-bg', { src: `${F}/card-subway.webp`, alt: '' });

function summaryFace(ride, { peek = false } = {}) {
  const kept = ride.stops.filter((x) => x.chosen === 'mine').length;
  const ai = ride.stops.length - kept;
  const totalMs = (ride.endedAt || performance.now()) - ride.startedAt;
  let time;
  if (ride.train === 'local') {
    const words = ride.stops.reduce((a, x) => a + wordCount(x.mine), 0);
    time = `You spent ${durationText(totalMs)} reflecting, and wrote ${words} word${words === 1 ? '' : 's'}.`;
  } else {
    const local = state.rides.local;
    const saved = local?.endedAt ? local.endedAt - local.startedAt - totalMs : ride.stops.reduce((a, x) => a + (x.leftWithMs || 0), 0);
    time = `You saved ${durationText(saved)}. What will you do with them?`;
  }
  return h(
    `div.card-face.mc-face.mc-summary${peek ? '.peek' : ''}`,
    {},
    bg(),
    linesSvg(SUM_LINES, { className: 'mc-lines', width: CARD.w, height: CARD.h }),
    h('span.mc-dot'),
    h('div.mc-band.full'),
    h('p.mc-train', { text: `${ride.train.toUpperCase()} TRAIN` }),
    h('p.mc-title', { text: 'SUMMARY' }),
    h(
      'div.mc-tally',
      {},
      h('p', { text: `You kept ${kept} of your own words and ${ai} of the AI-generated summaries.` }),
      h('p', { text: time })
    )
  );
}

function summaryCard(ride) {
  const face = summaryFace(ride);
  const btn = h('button.card-flip.mc-next', { type: 'button', text: 'NEXT >' });
  face.append(btn);
  const el = h('div.card3d.mem-card', { style: { width: `${CARD.w}px`, height: `${CARD.h}px` } }, face);
  let advance = () => {};
  return {
    el,
    setLive: (on) => (face.inert = !on),
    focus: () => btn.focus({ preventScroll: true }),
    advance: () => advance(),
    bind: ({ next, single }) => {
      advance = next;
      if (single) btn.textContent = 'CLOSE >';
      btn.addEventListener('click', (e) => (e.stopPropagation(), next()));
      face.addEventListener('click', next);
    },
  };
}

function memCard(ride, i) {
  const mem = state.memories[i];
  const stop = ride.stops[i];
  return memCardFrom({ src: mem.key.display || mem.key.thumb, date: mem.date, num: `${i + 1}/${state.memories.length}`, text: stop.caption, mine: stop.chosen === 'mine' });
}

/** A memory kept on this device (or any memory): its card on its own over the map. */
export function openMemory(root, data) {
  openStack(root, [memCardFrom(data)], { single: true });
}

/** data: { src, date, num, text, mine } */
function memCardFrom({ src, date, num, text: words, mine }) {
  const mem = { date, key: { display: src } };
  const n = num;
  const text = (words || '').trim() || (mine ? '(You kept your own words, but wrote nothing.)' : '—');

  const flipBtn = h('button.card-flip', { type: 'button', text: 'FLIP >', 'aria-label': `Flip: see the words you kept for ${mmdd(mem.date)}` });
  const front = h(
    'div.card-face.mc-face.mc-front',
    {},
    bg(),
    h('img.mc-photo', { src: mem.key.display || mem.key.thumb, alt: `Photo from ${mmdd(mem.date)}` }),
    h('p.mc-num', { text: n }),
    h('div.mc-band.side'),
    flipBtn
  );
  const nextBtn = h('button.card-flip.mc-next', { type: 'button', text: 'NEXT >' });
  const back = h(
    'div.card-face.card-back.mc-face.mc-back',
    {},
    bg(),
    h('div.mc-desc', { class: `mc-desc${mine ? '' : ' ai'}`, text }),
    h('p.mc-num', { text: n }),
    h('div.mc-band.wide'),
    h('p.mc-who', { text: mine ? 'YOUR OWN WORDS' : 'AI-GENERATED' }),
    nextBtn
  );
  back.inert = true;
  const inner = h('div.card-inner', {}, front, back);
  const el = h('div.card3d.mem-card', { style: { width: `${CARD.w}px`, height: `${CARD.h}px` } }, inner);

  let flipped = false;
  let live = false;
  const flip = () => {
    flipped = !flipped;
    front.inert = !live || flipped;
    back.inert = !live || !flipped;
    if (reducedMotion()) gsap.set(inner, { rotationY: flipped ? 180 : 0 });
    else gsap.to(inner, { rotationY: flipped ? 180 : 0, duration: 0.7, ease: 'power2.inOut' });
    (flipped ? nextBtn : flipBtn).focus({ preventScroll: true });
  };
  let next = () => {};
  return {
    el,
    setLive: (on) => {
      live = on;
      front.inert = !on || flipped;
      back.inert = !on || !flipped;
    },
    focus: () => (flipped ? nextBtn : flipBtn).focus({ preventScroll: true }),
    advance: () => (flipped ? next() : flip()),
    bind: ({ next: n2, last, single }) => {
      next = n2;
      if (single) nextBtn.textContent = 'CLOSE >';
      else if (last) nextBtn.textContent = 'DONE >';
      flipBtn.addEventListener('click', (e) => (e.stopPropagation(), flip()));
      front.addEventListener('click', flip);
      nextBtn.addEventListener('click', (e) => (e.stopPropagation(), next()));
      back.addEventListener('click', flip); // the back flips back over
    },
  };
}

function durationText(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s >= 120) return `${Math.round(s / 60)} minutes`;
  if (s >= 60) return `1 minute${s % 60 ? ` ${s % 60} seconds` : ''}`;
  return `${s} second${s === 1 ? '' : 's'}`;
}
