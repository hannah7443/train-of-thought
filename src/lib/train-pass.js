// A train of repeating car tiles that photos can ride in. Used by the cover,
// and meant to be reused for the boarding transition after the photo chooser.
//
// Geometry from Figma `new-train-long`: one car image (1385.6 × 592)
// followed by the same image flipped horizontally, 1362.16 px later. That
// pair repeats every PERIOD px. `new-train-cover` (68:107) is the same car,
// scaled 1.2336. The car image is rebuilt from Figma's source photo with
// window cutouts that follow the real window seals (Figma's were rough).
import { gsap } from 'gsap';
import { h, s, box } from './dom.js';

export const CAR = { w: 1385.6, h: 592 };
const MIRROR_AT = 1362.16;
export const PERIOD = 2 * MIRROR_AT;
export const CAR_SRC = '/media/figma/car-c.webp';

const mirror = ({ x, y, w, h: hh }) => ({ x: MIRROR_AT + CAR.w - (x + w), y, w, h: hh });
const door1 = { x: 346, y: 170, w: 108, h: 235 };
const door2 = { x: 534, y: 168, w: 110, h: 236 };
const big = { x: 908, y: 153, w: 261, h: 253 };
// Window cutouts of one pair, in pair-local units (x, y, w, h). "joint" is
// the car's right-hand pane, which runs on into its mirror's.
export const WINDOWS = {
  door1,
  door2,
  big,
  joint: { x: 1191, y: 159, w: 366, h: 243 },
  mirrorBig: mirror(big),
  mirrorDoor2: mirror(door2),
  mirrorDoor1: mirror(door1),
};

// Where pair 0 sits for the screens that stand still in the train (strip
// transforms, from the Figma frames' car positions):
//   ride    `new local/express` 70:261: question | photo | date or timer
//   chooser `new comparator` 68:139: yours | photo | the AI's
export const VIEWS = {
  // The three windows centred on the stage (the photo pane in the middle).
  ride: { x: -1105.1, y: 23.4, scale: 1.27 },
  chooser: { x: -971.5, y: 85.9, scale: 1.1732 },
};

/** A train standing still at `view`, with `src` in pair 0's middle pane. */
export function standingTrain(view, src) {
  const strip = trainStrip({ from: 0, to: 0 });
  gsap.set(strip.el, view);
  const photo = src ? strip.place(src, 0, 'joint') : null;
  const rect = (name) => toScreen(strip.windowRect(0, name), view);
  return { strip, el: strip.el, photo, rect };
}

let filterId = 0;

// Phones and tablets: the SVG motion blur repaints the whole train on the CPU
// every frame (the main cause of lag there), so they go without it, and the
// footage changes speed in coarser steps (each change can stall iOS video).
const LITE =
  typeof matchMedia !== 'undefined' &&
  (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4);

/**
 * Pairs `from`..`to` (inclusive). `srcFor(pairIndex, isMirror)` can swap a car image.
 * Place `el` with transform-origin 0 0.
 */
export function trainStrip({ from = -3, to = 0, srcFor = () => CAR_SRC } = {}) {
  const fid = `motion-blur-${filterId++}`;
  const blur = s('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: '0 0' });
  const svg = s('svg', { width: 0, height: 0, style: 'position:absolute' }, s('filter', { id: fid, x: '-5%', y: '0', width: '110%', height: '100%' }, blur));

  const photos = h('div', { style: { position: 'absolute', left: 0, top: 0 } });
  const cars = h('div', { style: { position: 'absolute', left: 0, top: 0 } });
  for (let p = from; p <= to; p++) {
    const x = p * PERIOD;
    cars.append(
      h('img.car-piece', { src: srcFor(p), alt: '', draggable: 'false', style: box(x, 0, CAR.w, CAR.h) }),
      h('img.car-piece', { src: srcFor(p, true), alt: '', draggable: 'false', style: { ...box(x + MIRROR_AT, 0, CAR.w, CAR.h), transform: 'scaleX(-1)' } })
    );
  }
  const bob = h('div', { style: { position: 'absolute', left: 0, top: 0, willChange: 'transform' } }, photos, cars);
  const el = h('div.train-strip', { style: { position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: 'transform' } }, svg, bob);

  const windowRect = (pair, name) => {
    const r = WINDOWS[name];
    return { x: pair * PERIOD + r.x, y: r.y, w: r.w, h: r.h };
  };

  /** Put a photo behind a window (slight bleed so the frame covers its edges). */
  const place = (src, pair, name) => {
    const r = windowRect(pair, name);
    const img = h('img.cover', { src, alt: '', style: { ...box(r.x - 6, r.y - 6, r.w + 12, r.h + 12), position: 'absolute' } });
    photos.append(img);
    return img;
  };

  /** Put any element behind a window (same bleed as a photo). */
  const placeEl = (el, pair, name) => {
    const r = windowRect(pair, name);
    Object.assign(el.style, { ...box(r.x - 6, r.y - 6, r.w + 12, r.h + 12), position: 'absolute' });
    photos.append(el);
    return el;
  };

  let blurOn = false;
  const setBlur = (px) => {
    if (LITE) return;
    const on = px > 0.4;
    if (on !== blurOn) {
      bob.style.filter = on ? `url(#${fid})` : '';
      blurOn = on;
    }
    if (on) blur.setAttribute('stdDeviation', `${px.toFixed(1)} 0`);
  };

  return { el, bob, place, placeEl, windowRect, setBlur };
}

/** Screen-space rect of a strip-local rect for a strip transform {x, y, scale}. */
export function toScreen(r, { x, y, scale }) {
  return { x: x + r.x * scale, y: y + r.y * scale, w: r.w * scale, h: r.h * scale };
}

/**
 * Moves a strip. Position is given by `u`, the screen x of the strip-local
 * point `anchor`, so zooming keeps that point steady. Every frame it turns
 * speed into motion blur, a 1-2 px bob, and (optionally) a faster footage
 * playback rate. Tween `driver.st` ({u, y, scale}) with gsap.
 */
export function trainDriver({ strip, anchor = 0, footage, maxRate = 4 }) {
  const st = { u: 0, y: 0, scale: 1 };
  const pos = () => ({ x: st.u - anchor * st.scale, y: st.y, scale: st.scale });
  const apply = () => gsap.set(strip.el, pos());
  let lastU = null;
  let lastT = 0;
  let speed = 0; // px/s, smoothed
  let phase = 0;
  const tick = (time) => {
    apply();
    if (lastU !== null) {
      const dt = Math.max(1 / 240, time - lastT);
      speed += (Math.abs(st.u - lastU) / dt - speed) * 0.35;
    }
    lastU = st.u;
    lastT = time;
    strip.setBlur(Math.min(14, speed / 220));
    phase += 0.9;
    gsap.set(strip.bob, { y: speed > 20 ? Math.sin(phase) * Math.min(1.5, speed / 400) : 0 });
    if (footage && api.footageLinked) {
      let rate = 1 + Math.min(maxRate - 1, speed / 900);
      if (LITE) rate = Math.round(rate * 2) / 2;
      if (Math.abs(footage.playbackRate - rate) > (LITE ? 0.25 : 0.05)) footage.playbackRate = rate;
    }
  };
  const api = {
    /** When true, the footage plays faster as the train speeds up. */
    footageLinked: true,
    st,
    pos,
    set(v) {
      Object.assign(st, v);
      lastU = null;
      speed = 0;
      apply();
    },
    stop() {
      gsap.ticker.remove(tick);
      strip.setBlur(0);
      gsap.set(strip.bob, { y: 0 });
      if (footage) footage.playbackRate = 1;
    },
  };
  // Added last: when GSAP's ticker is asleep (nothing else animating, e.g.
  // straight after another screen), add() runs the tick at once, so `api`
  // must already exist.
  gsap.ticker.add(tick);
  return api;
}

/**
 * The boarding choreography (cover, and the photo chooser → ride): the train
 * rolls in, each card joins its window as that window comes past, then the
 * train pulls away with them (the footage speeds up) and a later car eases
 * to a stop at `stop` ({u, y, scale} for `driver`).
 *
 * cards: [{ card, r, seat }]: `card` is absolutely positioned on the stage,
 * `seat` is its photo already in the strip (hidden until the card lands).
 * catchers: window name for each card, in pair 0.
 * onFinal(timeline, T): add tweens to the final stretch (lasts T s).
 */
export function departure({
  strip,
  driver,
  cards,
  catchers,
  stop,
  lead = 360, // cards set off for their window earlier…
  catchS = 0.3, // …and get there faster
  enterV = 2600,
  crawlV = 2400,
  awayV = 3600,
  onFinal,
  onDone,
}) {
  const vel = { v: 0 };
  const tweens = [];
  let ticking = false;
  let leaving = false;
  let finished = false;

  const land = (c) => {
    if (c.done) return;
    c.done = true;
    c.tween?.kill();
    c.seat.style.opacity = 1; // now seen through the glass, behind the car
    c.card.remove();
  };
  const join = (c, i) => {
    c.started = true;
    const win = strip.windowRect(0, catchers[i]);
    const bleed = { x: win.x - 6, y: win.y - 6, w: win.w + 12, h: win.h + 12 };
    const from = { x: c.card.offsetLeft, y: c.card.offsetTop, w: c.card.offsetWidth, h: c.card.offsetHeight };
    const p = { t: 0 };
    c.tween = gsap.to(p, {
      t: 1,
      duration: catchS,
      ease: 'power2.inOut',
      onUpdate: () => {
        const to = toScreen(bleed, driver.pos());
        const k = p.t;
        Object.assign(c.card.style, {
          left: `${from.x + (to.x - from.x) * k}px`,
          top: `${from.y + (to.y - from.y) * k}px`,
          width: `${from.w + (to.w - from.w) * k}px`,
          height: `${from.h + (to.h - from.h) * k}px`,
          borderRadius: `${c.r + (12 - c.r) * k}px`,
        });
      },
      onComplete: () => land(c),
    });
  };
  const cruise = (time, deltaMs) => {
    driver.st.u += (vel.v * Math.min(deltaMs, 50)) / 1000;
    const pos = driver.pos();
    cards.forEach((c, i) => {
      if (c.started) return;
      const win = toScreen(strip.windowRect(0, catchers[i]), pos);
      if (win.x + win.w / 2 >= c.card.offsetLeft + c.card.offsetWidth / 2 - lead) join(c, i);
    });
    if (!leaving && cards.every((c) => c.done)) {
      leaving = true;
      pullAway();
    }
  };
  // The last stretch is a position tween whose starting speed matches the
  // train's (power2.out starts at 2·D/T).
  const pullAway = () => {
    driver.footageLinked = true;
    tweens.push(
      gsap.to(vel, {
        v: awayV,
        duration: 1.8,
        ease: 'power2.in',
        onComplete: () => {
          gsap.ticker.remove(cruise);
          ticking = false;
          const d = stop.u - driver.st.u;
          const T = (2 * d) / vel.v;
          const end = gsap.timeline({ onComplete: finish });
          end.to(driver.st, { u: stop.u, duration: T, ease: 'power2.out' }, 0);
          end.to(driver.st, { y: stop.y, scale: stop.scale, duration: T, ease: 'power2.inOut' }, 0);
          onFinal?.(end, T);
          tweens.push(end);
        },
      })
    );
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    driver.stop();
    onDone?.();
  };
  const kill = () => {
    tweens.forEach((t) => t.kill());
    cards.forEach((c) => c.tween?.kill());
    if (ticking) gsap.ticker.remove(cruise);
    ticking = false;
  };

  return {
    start() {
      driver.footageLinked = false; // footage only speeds up as the train leaves
      vel.v = enterV;
      tweens.push(gsap.to(vel, { v: crawlV, duration: 0.6, ease: 'power1.out' }));
      gsap.ticker.add(cruise);
      ticking = true;
    },
    kill,
    /** Jump to the end: everyone seated, train at `stop`. */
    skip() {
      kill();
      cards.forEach(land);
      driver.set(stop);
      finish();
    },
  };
}

/**
 * Between screens that stand in the train (ride ⇄ chooser): the car pulls
 * away and the next one eases in at `toView`, with `toSrc` in its middle
 * window. The standing car is swapped for a longer train that looks the same
 * at the start. dir 1 = train moves right (onwards), -1 = left (back).
 * Calls onArrive() when it has stopped. Returns a kill function.
 */
export function rollTo({ standing, fromView, toView, toSrc, footage, dir = 1, duration = 2.6, onArrive }) {
  const far = 2 * dir; // the arriving car is two pairs behind (onwards) or ahead (back)
  const strip = trainStrip({ from: Math.min(0, -far), to: Math.max(0, -far) });
  // Same picture as the standing car: its photo (and any blur) in pair 0.
  const old = standing.photo;
  if (old) {
    const img = strip.place(old.currentSrc || old.src, 0, 'joint');
    img.style.filter = old.style.filter;
  }
  strip.place(toSrc, -far, 'joint');
  standing.el.replaceWith(strip.el);

  const anchor = -far * PERIOD;
  const driver = trainDriver({ strip, anchor, footage });
  const at = (v) => ({ u: v.x + anchor * v.scale, y: v.y, scale: v.scale });
  const start = at(fromView);
  driver.set(start);
  // u is the screen x of the arriving car; it ends where toView puts pair 0.
  const end = { u: toView.x, y: toView.y, scale: toView.scale };
  const tl = gsap.timeline({
    onComplete: () => {
      driver.stop();
      onArrive?.();
    },
  });
  tl.to(driver.st, { u: end.u, duration, ease: 'power2.inOut' }, 0);
  tl.to(driver.st, { y: end.y, scale: end.scale, duration, ease: 'power2.inOut' }, 0);
  return () => {
    tl.kill();
    driver.stop();
  };
}

/** Start a footage video at `t` s (to carry it on across screens). */
export function seekFootage(video, t) {
  if (!t) return;
  const seek = () => (video.currentTime = t);
  if (video.readyState >= 1) seek();
  else video.addEventListener('loadedmetadata', seek, { once: true });
}
