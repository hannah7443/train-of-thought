// "Lens bloom" photo stream for screen 3 (see SPEC-lens-bloom.md).
// A filmstrip of tiny thumbnails runs along the blue line. Passing through
// the lens zone, each photo lifts off the line, grows and scatters into an
// overlapping cloud, then settles back onto the line on the way out. All
// motion comes from each photo's distance `s` along the path plus a few
// random values fixed when it's created, in a single rAF loop.
import { gsap } from 'gsap';
import { h, s as svgEl, reducedMotion } from '../lib/dom.js';

const STAGE_W = 1280;
const STAGE_H = 832;
const phone = () => Math.min(window.innerWidth, window.innerHeight) < 600;

// Starting values; adjust by eye.
export const CONFIG = {
  crossSeconds: 1.0, // time for a photo to cross the lens zone
  lensX: 590, // lens center (on the horizontal run, left of the turn)
  lensW: () => (phone() ? 0.7 : 0.45) * STAGE_W,
  baseH: 26, // filmstrip thumbnail height on the line
  gap: 4, // gap between thumbnails on the line
  maxH: () => (phone() ? [60, 100] : [90, 150]), // enlarged height range
  liftSD: 0.16 * STAGE_H, // spread of the cloud up and down
  liftMax: () => (phone() ? 0.25 : 0.34) * STAGE_H,
  drift: 40, // ± px horizontal offset
  tilt: 2, // ± deg in-plane rotation
  turn: 12, // ± deg Y rotation
  maxCars: 150, // photos on the line at once
  repeats: Infinity, // after its first pass, how many more times each photo rides through (0 = once only)
  minLoop: 720, // a round of the set takes at least this much line, so a few photos don't pack it with copies
  exitSpeedup: 8, // on continue, the stream speeds up to this many times faster…
  exitRamp: 0.9, // …over this many seconds (eased), then runs off the end of the line
};

const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => {
  // Box–Muller
  let u = 0;
  let v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

/**
 * @param {object} o
 * @param {HTMLElement} o.stage  container (1280×832 stage coordinates)
 * @param {string} o.path        SVG path data in stage coordinates
 * @param {Element} [o.before]   insert the layer before this element (keeps UI on top)
 * @param {Function} [o.onEnd]   called once the last repeat has passed through the lens
 * @param {Function} [o.onPassed] called once every photo of the final set has passed through the lens once
 * @returns {{ addPhoto(photo), setPhotos(photos), drain(opts), tail(): number|null, length: number, stop() }}
 */
export function startBloom({ stage, path, before = null, onEnd = null, onPassed = null }) {
  const layer = h('div.bloom', { 'aria-hidden': 'true' });
  stage.insertBefore(layer, before);

  // Path lookup table (1 px steps) so the loop never calls getPointAtLength.
  const probe = svgEl('svg', { width: 0, height: 0, style: 'position:absolute' }, svgEl('path', { d: path }));
  document.body.append(probe);
  const el = probe.firstChild;
  const L = el.getTotalLength();
  const lut = new Float32Array((Math.ceil(L) + 1) * 2);
  for (let i = 0; i <= Math.ceil(L); i++) {
    const p = el.getPointAtLength(Math.min(i, L));
    lut[i * 2] = p.x;
    lut[i * 2 + 1] = p.y;
  }
  probe.remove();
  const end = { x: lut[lut.length - 2], y: lut[lut.length - 1] };
  const endDir = (() => {
    const n = lut.length / 2 - 1;
    const dx = lut[n * 2] - lut[(n - 5) * 2];
    const dy = lut[n * 2 + 1] - lut[(n - 5) * 2 + 1];
    const m = Math.hypot(dx, dy) || 1;
    return { x: dx / m, y: dy / m };
  })();
  // Length of the horizontal run: the lens works only there.
  let turnAt = L;
  for (let i = 1; i <= Math.ceil(L); i++) {
    if (Math.abs(lut[i * 2 + 1] - lut[1]) > 2) {
      turnAt = i - 1;
      break;
    }
  }
  const pointAt = (s) => {
    if (s <= 0) return { x: lut[0] + s, y: lut[1] };
    if (s >= L) return { x: end.x + endDir.x * (s - L), y: end.y + endDir.y * (s - L) };
    const i = Math.floor(s);
    const k = s - i;
    return { x: lut[i * 2] + (lut[i * 2 + 2] - lut[i * 2]) * k, y: lut[i * 2 + 1] + (lut[i * 2 + 3] - lut[i * 2 + 1]) * k };
  };

  const lensW = CONFIG.lensW();
  const [minH, maxH] = CONFIG.maxH();
  const liftMax = CONFIG.liftMax();
  const sp = { v: lensW / CONFIG.crossSeconds }; // px/s along the path
  let draining = false; // when true, no new photos join

  // Feed: newly processed photos first (in arrival order), then the set
  // repeats, CONFIG.repeats more times at most.
  const ready = []; // decoded photos {src, ar}
  const pending = [];
  let cycle = 0;
  let repeats = 0; // photos fed from the repeat cycle so far
  let finished = false; // processing done (setPhotos called)
  let ended = false;
  let passed = false;
  let keepIds = null; // ids in the final set, once setPhotos is called
  const canRepeat = () => ready.length > 0 && repeats < CONFIG.repeats * ready.length;
  const next = () => {
    if (pending.length) return pending.shift();
    if (!canRepeat()) return null;
    repeats++;
    return ready[cycle++ % ready.length];
  };

  const cars = []; // ordered from front (largest s) to back
  const makeCar = (item, s) => {
    const H = rand(minH, maxH);
    const W = H * item.ar;
    const img = h('img.bloom-photo', { src: item.src, alt: '', draggable: 'false', style: { width: `${W}px`, height: `${H}px` } });
    layer.append(img);
    const lift = Math.max(-liftMax, Math.min(liftMax, gauss() * CONFIG.liftSD));
    return {
      img,
      s,
      w: CONFIG.baseH * item.ar, // width on the line
      W,
      H,
      lift,
      drift: rand(-CONFIG.drift, CONFIG.drift),
      tilt: rand(-CONFIG.tilt, CONFIG.tilt),
      turn: rand(-CONFIG.turn, CONFIG.turn),
      zBias: Math.random(),
      framed: false,
    };
  };

  // Extra space before a new round of the set starts, so a small set is
  // spaced out along the line rather than repeated end to end.
  const roundGap = () => {
    const setW = ready.reduce((sum, r) => sum + CONFIG.baseH * r.ar + CONFIG.gap, 0);
    return Math.max(0, CONFIG.minLoop - setW);
  };
  const spawn = () => {
    if (draining) return;
    for (let guard = 0; guard < 20 && cars.length < CONFIG.maxCars; guard++) {
      const last = cars[cars.length - 1];
      const item = pending[0] || (canRepeat() ? ready[cycle % ready.length] : null);
      if (!item) return;
      const w = CONFIG.baseH * item.ar;
      const gap = CONFIG.gap + (!pending.length && cycle % ready.length === 0 ? roundGap() : 0);
      const s = last ? last.s - last.w / 2 - gap - w / 2 : -w / 2;
      if (s < -w / 2 - 4) return; // no room yet
      const first = pending.length > 0; // a photo's first time through
      const car = makeCar(next(), s);
      car.first = first;
      cars.push(car);
    }
  };

  const draw = (c) => {
    const p = pointAt(c.s);
    let f = 0;
    if (c.s > 0 && c.s < turnAt) {
      const t = (p.x - CONFIG.lensX) / (lensW / 2);
      f = Math.abs(t) >= 1 ? 0 : Math.pow(1 - t * t, 1.5);
    }
    const x = p.x + c.drift * f;
    const y = p.y + c.lift * f;
    const hNow = CONFIG.baseH + (c.H - CONFIG.baseH) * f;
    const k = hNow / c.H;
    c.img.style.transform =
      `translate3d(${(x - c.W / 2).toFixed(2)}px, ${(y - c.H / 2).toFixed(2)}px, 0) ` +
      `perspective(900px) rotateY(${(c.turn * f).toFixed(2)}deg) rotate(${(c.tilt * f).toFixed(2)}deg) scale(${k.toFixed(4)})`;
    c.img.style.zIndex = String(Math.round(f * 1000 + c.zBias));
    // A soft shadow fades in once a photo is large (no stroke).
    const a = Math.max(0, Math.min(1, (f - 0.35) / 0.4));
    if (a > 0 || c.framed) {
      c.framed = a > 0;
      c.img.style.boxShadow = a > 0 ? `0 ${(10 / k).toFixed(1)}px ${(28 / k).toFixed(1)}px rgba(0, 0, 0, ${(0.45 * a).toFixed(3)})` : '';
    }
  };

  let raf = 0;
  let last = 0;
  const frame = (now) => {
    // Keep the loop alive even if one frame throws (e.g. in onEnd).
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    for (const c of cars) c.s += sp.v * dt;
    while (cars.length && pointAt(cars[0].s - cars[0].w).y > STAGE_H + 40) cars.shift().img.remove();
    spawn();
    cars.forEach(draw);
    // Every photo has been through the lens once (repeats may follow).
    if (finished && !passed && !pending.length && !cars.some((c) => c.first && pointAt(c.s - c.w / 2).x <= CONFIG.lensX + lensW / 2 && c.s - c.w / 2 <= turnAt)) {
      passed = true;
      onPassed?.();
    }
    // Out of photos and repeats: tell the screen once the last one has cleared the lens.
    if (finished && !ended && !draining && !pending.length && !canRepeat()) {
      const t = cars[cars.length - 1];
      if (!t || t.s - t.w / 2 > turnAt || pointAt(t.s - t.w / 2).x > CONFIG.lensX + lensW / 2) {
        ended = true;
        onEnd?.();
      }
    }
  };

  const still = reducedMotion();
  // Reduced motion: lay the line out once, with a static cloud.
  const layoutStill = () => {
    cars.splice(0).forEach((c) => c.img.remove());
    if (!ready.length) return;
    let s = L;
    let i = 0;
    while (s > 0 && i < CONFIG.maxCars) {
      const item = ready[i++ % ready.length];
      const w = CONFIG.baseH * item.ar;
      cars.push(makeCar(item, s - w / 2));
      s -= w + CONFIG.gap;
    }
    cars.forEach(draw);
  };
  let stillTimer = 0;

  const onVisibility = () => {
    cancelAnimationFrame(raf);
    last = 0;
    if (!document.hidden && !still) raf = requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (!still) raf = requestAnimationFrame(frame);

  return {
    /** A photo finished processing: decode it, then it joins the line. */
    async addPhoto(photo) {
      const img = new Image();
      img.src = photo.thumb;
      try {
        await img.decode();
      } catch {
        return;
      }
      const ar = img.naturalWidth / img.naturalHeight;
      // A bad size (0 or NaN) would put the photo at an infinite distance and stall the line.
      const item = { id: photo.id, src: photo.thumb, ar: Number.isFinite(ar) && ar > 0 ? Math.min(3, Math.max(0.33, ar)) : 1 };
      // Decoded after the final set came in: only if it was kept, and only once.
      if (keepIds && (!keepIds.has(item.id) || ready.some((r) => r.id === item.id))) return;
      ready.push(item);
      pending.push(item);
      if (still) {
        clearTimeout(stillTimer);
        stillTimer = setTimeout(layoutStill, 150);
      }
    },
    /** The final set (after dedupe), in date order: the line repeats only these. */
    setPhotos(photos) {
      const keep = new Set(photos.map((p) => p.id));
      keepIds = keep;
      const byId = new Map(ready.map((r) => [r.id, r]));
      const ordered = photos.map((p) => byId.get(p.id)).filter(Boolean);
      ready.splice(0, ready.length, ...ordered);
      for (let i = pending.length - 1; i >= 0; i--) if (!keep.has(pending[i].id)) pending.splice(i, 1);
      cycle = 0;
      finished = true;
      if (still) layoutStill();
    },
    /** On continue: no new photos join, and the stream eases up to speed. */
    drain({ factor = CONFIG.exitSpeedup, duration = CONFIG.exitRamp } = {}) {
      draining = true;
      gsap.to(sp, { v: sp.v * factor, duration, ease: 'power2.in' });
    },
    /** Distance along the path of the last photo still on the line (null when none). */
    tail() {
      const c = cars[cars.length - 1];
      return c ? c.s - c.w / 2 : null;
    },
    /** Total path length. */
    length: L,
    stop() {
      gsap.killTweensOf(sp);
      cancelAnimationFrame(raf);
      clearTimeout(stillTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      layer.remove();
    },
  };
}
