// 2. Preview (Figma preview-1 77:739, preview-2 77:792, preview-3 77:839).
// Between the cover and the upload. The map's lines draw out one at a time
// and the words appear along them as the line reaches each letter: letters
// stay upright and follow the line's shape (along a horizontal run, stacked
// down a vertical one), on the side of the line the frames put them.
//   1. red draws:    time · is · fleeting.
//   2. green draws:  are your memories fading away ?
//   3. green leaves; follow (red) · your · train of thought (yellow draws) · to find out. (down the second yellow line)
import { gsap } from 'gsap';
import { h, bleedBox, reducedMotion } from '../lib/dom.js';
import { linesSvg, extendEnds } from '../lib/lines.js';
import { LINES, MAP_BG } from '../lib/map-data.js';
import { go, nav } from '../main.js';

const SPEED = 820; // px of line per second
const FONT = { size: 44, track: -1.76, stack: 40, space: 22 }; // Plex Mono 44, -4%; vertical runs step 40px (Figma), spaces less

// Words: the centre of the first letter in the Figma frame, and the line it rides.
// Most sit straight along their stretch of line; 'bend' follows the line round its corner.
const PHASES = [
  {
    steps: [{ draw: 'red', words: [['time', 272, 101], ['is', 648, 242], ['fleeting.', 829, 469]] }],
  },
  {
    steps: [
      {
        draw: 'green',
        // Along the top, then down the side after the corner (Figma: "away" stacked, a gap, "?").
        words: [['are your memories fading', 412, 196], ['away', 881, 236], ['?', 881, 436]],
      },
    ],
  },
  {
    drop: ['green'],
    steps: [
      { on: 'red', words: [['follow', 112, 174]] }, // left of Figma's 150: Plex Mono is wider than Geist
      { draw: 'yellow', words: [['your', 277, 200], ['train of thought', 313, 767]] },
      // Down the second yellow line (the one rising from the end of "train of thought"), read top to bottom.
      { on: 'yellow', words: [['to find out.', 648, 296]] },
    ],
  },
];

// Station dots from the three frames (centres); each joins the line it sits on.
const DOTS = [
  [375, 134], [381, 361], [858, 505], [973, 505], [201, 469], [201, 619], [457, 619], [461, 469], [462, 270], [694, 270],
  [700, 428], [793, 505], [1019, 507], [1019, 671], [1151, 676], [241, 131], [241, 232], [311, 131], [311, 232], [381, 232],
  [311, 405], [311, 621], [614, 270], [614, 232], [752, 232], [858, 448], [858, 678], [858, 232], [311, 678], [316, 732],
  [612, 729], [614, 159], [747, 159], [752, 395], [916, 443], [916, 111], [614, 676],
];

export default function preview(root) {
  const [bx, by, bw, bh] = MAP_BG.rect;
  const used = LINES.filter((l) => l.name !== 'blue');
  const svg = linesSvg(used);
  const letters = h('div.pv-words', { 'aria-hidden': 'true' });
  const dotsEl = h('div');
  const skip = h('button.link.cover-skip', { type: 'button', text: 'skip', 'aria-label': 'Skip the preview' });
  const said = h('p.sr-only', { text: 'Time is fleeting. Are your memories fading away? Follow your train of thought to find out.' });
  root.append(h('img.cover', { src: MAP_BG.src, alt: '', style: bleedBox(bx, by, bw, bh) }), svg, dotsEl, letters, said, skip);
  const stubs = extendEnds(svg);
  nav(root, { back: () => go('cover'), home: false });

  let done = false;
  const tl = gsap.timeline({ paused: true });
  const next = () => {
    if (done) return;
    done = true;
    tl.kill();
    go('upload');
  };
  skip.addEventListener('click', next);

  // Geometry of each line, in stage coordinates.
  const geo = {};
  for (const l of used) {
    const path = svg.querySelector(`path[data-line="${l.name}"]:not([data-stub])`);
    const L = path.getTotalLength();
    const [ax, ay] = l.at;
    // Sampled once (getPointAtLength is slow; everything below reads this table).
    const STEP = 2;
    const n = Math.ceil(L / STEP);
    const lut = new Float32Array((n + 1) * 2);
    for (let i = 0; i <= n; i++) {
      const p = path.getPointAtLength(Math.min(L, i * STEP));
      lut[i * 2] = p.x + ax;
      lut[i * 2 + 1] = p.y + ay;
    }
    const pt = (s) => {
      const f = Math.max(0, Math.min(n, Math.max(0, Math.min(L, s)) / STEP));
      const i = Math.min(n - 1, Math.floor(f));
      const k = f - i;
      return { x: lut[i * 2] + (lut[i * 2 + 2] - lut[i * 2]) * k, y: lut[i * 2 + 1] + (lut[i * 2 + 3] - lut[i * 2 + 1]) * k };
    };
    const tan = (s) => {
      const a = pt(s - 2);
      const b = pt(s + 2);
      const n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: (b.x - a.x) / n, y: (b.y - a.y) / n };
    };
    const nearest = (x, y) => {
      let best = 0;
      let bd = Infinity;
      for (let i = 0; i <= n; i++) {
        const d = (lut[i * 2] - x) ** 2 + (lut[i * 2 + 1] - y) ** 2;
        if (d < bd) (bd = d), (best = Math.min(L, i * STEP));
      }
      return { s: best, d: Math.sqrt(bd) };
    };
    geo[l.name] = { path, L, pt, tan, nearest, stubs: stubs.filter((st) => st.getAttribute('data-line') === l.name) };
    path.style.strokeDasharray = `${L} ${L}`;
    path.style.strokeDashoffset = `${L}`;
  }
  stubs.forEach((st) => {
    st.style.opacity = 0;
    const len = st.getTotalLength();
    st.style.strokeDasharray = `${len} ${len}`;
    st.style.strokeDashoffset = st.getAttribute('data-stub') === 'end' ? `${len}` : '0';
  });

  // Letter widths (Geist must be loaded to measure).
  const ctx = document.createElement('canvas').getContext('2d');
  const width = (ch) => {
    ctx.font = `${FONT.size}px "IBM Plex Mono"`;
    return ctx.measureText(ch).width + FONT.track;
  };

  // Lay a word out along a line: returns [{el, s}] (s = where the line must reach).
  const layWord = (line, [text, x, y, mode]) => {
    const g = geo[line];
    const { s: s0 } = g.nearest(x, y);
    if (mode !== 'bend') {
      // Straight, along the line's direction at the word (snapped to the axis).
      const t0 = g.tan(s0);
      // (A vertical word always reads top to bottom, whichever way its line runs.)
      const d = Math.abs(t0.x) >= Math.abs(t0.y) ? { x: Math.sign(t0.x) || 1, y: 0 } : { x: 0, y: 1 };
      const adv = (ch) => width(ch) * Math.abs(d.x) + (ch === ' ' ? FONT.space : FONT.stack) * Math.abs(d.y);
      const out = [];
      let acc = -adv(text[0]) / 2;
      for (const ch of text) {
        const a = adv(ch);
        const px = x + d.x * (acc + a / 2);
        const py = y + d.y * (acc + a / 2);
        if (ch !== ' ') {
          const el = h('span.pv-letter', { text: ch, style: { left: `${px}px`, top: `${py}px`, opacity: 0 } });
          letters.append(el);
          gsap.set(el, { xPercent: -50, yPercent: -50 });
          out.push({ el, s: g.nearest(px, py).s }); // appears when the line gets level with it
        }
        acc += a;
      }
      return out;
    }
    const t0 = g.tan(s0);
    const p0 = g.pt(s0);
    const side = (x - p0.x) * t0.y - (y - p0.y) * t0.x; // signed distance along the left normal
    const out = [];
    let s = s0 - (width(text[0]) * Math.abs(t0.x) + FONT.stack * Math.abs(t0.y)) / 2;
    for (const ch of text) {
      const t = g.tan(s);
      const adv = width(ch) * Math.abs(t.x) + FONT.stack * Math.abs(t.y);
      const c = s + adv / 2;
      const tc = g.tan(c);
      const p = g.pt(c);
      if (ch !== ' ') {
        const el = h('span.pv-letter', { text: ch, style: { left: `${p.x + tc.y * side}px`, top: `${p.y - tc.x * side}px`, opacity: 0 } });
        letters.append(el);
        gsap.set(el, { xPercent: -50, yPercent: -50 }); // centred (GSAP owns the transform: it scales them in)
        out.push({ el, s: c });
      }
      s += adv;
    }
    return out;
  };

  // Dots: each to the nearest line within reach.
  const dotsBy = { red: [], green: [], yellow: [] };
  for (const [x, y] of DOTS) {
    let best = null;
    for (const name of Object.keys(dotsBy)) {
      const n = geo[name].nearest(x, y);
      if (n.d < 16 && (!best || n.d < best.d)) best = { name, ...n };
    }
    if (!best) continue;
    const el = h('div.dot.station', { style: { left: `${x}px`, top: `${y}px`, opacity: 0 } });
    dotsEl.append(el);
    gsap.set(el, { xPercent: -50, yPercent: -50 });
    dotsBy[best.name].push({ el, s: best.s });
  }

  const reveal = (items) => {
    // items: [{el, s}] → function(lengthReached)
    const left = [...items].sort((a, b) => a.s - b.s);
    return (reached) => {
      while (left.length && left[0].s <= reached + 6) {
        const { el } = left.shift();
        gsap.fromTo(el, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' });
      }
    };
  };

  const build = () => {
    let t = 0.4;
    PHASES.forEach((phase, pi) => {
      const mine = [];
      if (phase.drop) {
        // The lines that leave take their dots and stubs with them.
        for (const name of phase.drop) {
          const g = geo[name];
          tl.to([g.path, ...g.stubs, ...dotsBy[name].map((d) => d.el)], { opacity: 0, duration: 0.6 }, t);
        }
        t += 0.5;
      }
      for (const step of phase.steps) {
        const line = step.draw || step.on;
        const g = geo[line];
        const items = step.words.flatMap((w) => layWord(line, w));
        mine.push(...items.map((i) => i.el));
        if (step.draw) {
          const show = reveal([...items, ...dotsBy[line]]);
          const p = { len: 0 };
          const dur = g.L / SPEED;
          // A start stub (off the window's edge) is there as the line sets off;
          // an end stub draws on out of the window once the line reaches it.
          const startStubs = g.stubs.filter((st) => st.getAttribute('data-stub') === 'start');
          const endStubs = g.stubs.filter((st) => st.getAttribute('data-stub') === 'end');
          tl.to(startStubs, { opacity: 1, duration: 0.3 }, t);
          tl.to(p, {
            len: g.L,
            duration: dur,
            ease: 'none',
            onUpdate: () => {
              g.path.style.strokeDashoffset = `${g.L - p.len}`;
              show(p.len);
            },
          }, t);
          if (endStubs.length) {
            tl.set(endStubs, { opacity: 1 }, t + dur);
            tl.to(endStubs, { strokeDashoffset: 0, duration: 0.6, ease: 'power1.out' }, t + dur);
          }
          t += dur;
        } else {
          // Written along a line that's already there, in reading order
          // (whichever way the line itself runs).
          const each = 0.09;
          items.forEach(({ el }, k) => {
            tl.fromTo(el, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' }, t + k * each);
          });
          const dur = Math.max(0.5, items.length * each);
          t += dur + 0.15;
        }
      }
      t += pi === PHASES.length - 1 ? 2.8 : 2.2; // hold to read
      if (pi < PHASES.length - 1) {
        tl.to(mine, { opacity: 0, duration: 0.5 }, t);
        t += 0.4;
      }
    });
    // Everything fades, and on to the upload.
    tl.to([svg, dotsEl, letters], { opacity: 0, duration: 0.6 }, t);
    tl.call(next, null, t + 0.6);
  };

  let started = false;
  let timer = 0;
  const start = () => {
    if (started || done) return;
    started = true;
    if (reducedMotion()) {
      // No motion: the last frame, held, then on.
      for (const name of ['red', 'yellow']) {
        geo[name].path.style.strokeDashoffset = '0';
        geo[name].stubs.forEach((st) => ((st.style.opacity = 1), (st.style.strokeDashoffset = '0')));
        dotsBy[name].forEach((d) => (d.el.style.opacity = 1));
      }
      for (const step of PHASES[2].steps) for (const w of step.words) layWord(step.draw || step.on, w).forEach((i) => (i.el.style.opacity = 1));
      timer = setTimeout(next, 4000);
      return;
    }
    build();
    tl.play();
  };
  // Measure once Geist is ready (don't wait forever).
  Promise.race([document.fonts.load(`${FONT.size}px "IBM Plex Mono"`), new Promise((r) => setTimeout(r, 300))]).then(start);

  return () => {
    done = true;
    clearTimeout(timer);
    tl.kill();
  };
}
