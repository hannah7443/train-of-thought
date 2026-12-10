// 6. Random photo chooser (Figma `random photo chooser` 59:3500).
// Boarding works like the cover: the train rolls in, the 5 photos join its
// windows, it pulls away with them, and a later car slows to a stop with the
// first memory in its middle window: the first frame of the ride.
import { gsap } from 'gsap';
import { h, box, footage, reducedMotion, wait } from '../lib/dom.js';
import { trainStrip, trainDriver, departure, PERIOD, VIEWS } from '../lib/train-pass.js';
import { pickMemories, prepareMemory } from '../lib/photos.js';
import { describeMemory, SoldOutError } from '../lib/ai.js';
import { mmdd } from '../lib/format.js';
import { state, go, startRide, soldOut, nav } from '../main.js';

// Card slots from the frame: [x, y, w, h, radius]
const SLOTS = [
  [50, 274, 212, 283, 25],
  [285, 275, 212, 282, 35],
  [520, 275, 212, 283, 28],
  [755, 261, 222, 296, 25],
  [1000, 258, 224, 299, 25],
];

// As on the cover: the windows of the front pair that catch the cards, and
// the pair that stops (`u` = screen x of its car's left edge).
const CATCHERS = ['big', 'joint', 'mirrorBig', 'mirrorDoor2', 'mirrorDoor1'];
const STOP_PAIR = -3;
const ANCHOR = STOP_PAIR * PERIOD;
const ENTER = { u: -2800 + ANCHOR, y: 83, scale: 1 };
const STOP = { u: VIEWS.ride.x, y: VIEWS.ride.y, scale: VIEWS.ride.scale };

export default function picker(root, { train = 'local' } = {}) {
  let alive = true;
  let cleanupBoarding = null;
  const memories = pickMemories(state.photos);
  state.memories = memories;
  // New stops: a new journey (any earlier rides were on other memories).
  state.rides = {};
  state.journeyId = crypto.randomUUID?.() || `j-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  // Fetch all 5 descriptions now, in parallel, so they're ready by the chooser.
  state.aiResults = memories.map((m, i) => {
    const p = describeMemory(m, i, { demo: state.demo });
    p.catch((err) => err instanceof SoldOutError && soldOut());
    return p.catch(() => ({ text: '', prompt: '', error: "The AI couldn't describe this one." }));
  });
  memories.forEach((m) => prepareMemory(m).catch(() => {}));

  const amber = footage('amber', [-129, -86, 1742, 980]);
  const title = h('p.t-head.shadow', { style: { left: '180px', top: '141px', width: '920px' }, text: `${memories.length} MEMORIES TO REVISIT TODAY` });
  root.append(amber, title);
  if (state.demo) root.append(h('p.demo-badge', { text: 'SAMPLE PHOTOS' }));

  const pool = state.photos;
  const cards = memories.map((mem, i) => {
    const [x, y, w, hh, r] = SLOTS[i + Math.floor((5 - memories.length) / 2)] || SLOTS[i];
    const img = h('img', { src: mem.key.thumb, alt: '' });
    const extra = mem.photos.length - 1;
    const card = h(
      'div.pick',
      { style: { ...box(x, y, w, hh), borderRadius: `${r}px` } },
      extra > 0 && h('div.stack', { style: { transform: 'translate(9px, -9px) rotate(3deg)' } }),
      extra > 1 && h('div.stack', { style: { transform: 'translate(4px, -4px) rotate(1.5deg)' } }),
      h('div.photo', { style: { borderRadius: `${r}px`, overflow: 'hidden' } }, img),
      extra > 0 && h('span.count', { text: `+${extra}` })
    );
    const date = h('p.t-date.pick-date.geist.shadow', { style: { left: `${x + w / 2 - 60}px`, top: '584px', width: '120px', opacity: 0 }, text: mmdd(mem.date) });
    root.append(card, date);
    return { card, img, date, mem };
  });

  const board = h('button.btn.geist', {
    type: 'button',
    style: { left: '440px', top: '680px', width: '400px', fontSize: '26px', opacity: 0 },
    text: `[ BOARD THE ${train.toUpperCase()} → ]`,
    onclick: () => {
      startRide(train);
      if (reducedMotion()) return go('ride', { stop: 0 });
      board.disabled = true;
      cleanupBoarding = boardTrain();
    },
  });
  root.append(board);

  (async () => {
    // Departure-board shuffle through the pool, landing left to right.
    if (!reducedMotion() && pool.length > 1) {
      cards.forEach(({ card }, i) => gsap.from(card, { y: 40, opacity: 0, duration: 0.5, delay: i * 0.08 }));
      const start = performance.now();
      await new Promise((resolve) => {
        const tick = () => {
          if (!alive) return resolve();
          const t = performance.now() - start;
          let landed = 0;
          cards.forEach((c, i) => {
            if (t > 1100 + i * 260) {
              if (c.img.src !== c.mem.key.thumb) c.img.src = c.mem.key.thumb;
              landed++;
            } else c.img.src = pool[Math.floor(Math.random() * pool.length)].thumb;
          });
          if (landed === cards.length) return resolve();
          setTimeout(tick, 75);
        };
        tick();
      });
    }
    if (!alive) return;
    cards.forEach(({ date }, i) => gsap.to(date, { opacity: 1, duration: 0.4, delay: i * 0.08 }));
    await wait(reducedMotion() ? 0 : 500);
    gsap.to(board, { opacity: 1, duration: 0.5, onComplete: () => board.classList.add('blink') });
    board.focus({ preventScroll: true });
  })();

  /** The cover's train motion, from these cards to the first stop of the ride. */
  function boardTrain() {
    gsap.killTweensOf(board); // its fade-in would re-add the blink when it finishes
    board.classList.remove('blink');
    gsap.to([title, board, navBar, ...cards.map((c) => c.date)], { opacity: 0, duration: 0.4 });
    navBar.inert = true;

    // The leaves footage of the ride comes up behind the train.
    // (Taller than on the ride, where the car covers the bottom edge.)
    const leaves = footage('leaves', [-104, -19, 1426, 870]);
    gsap.set(leaves, { opacity: 0 });
    amber.after(leaves);
    gsap.to(leaves, { opacity: 1, duration: 1.2, delay: 0.3 });
    gsap.to(amber, { opacity: 0, duration: 0.6, delay: 1.5 });

    const strip = trainStrip({ from: STOP_PAIR - 1, to: 0 }); // one extra car for wide windows
    leaves.after(strip.el);
    // The first memory is already sitting in the car that will stop.
    const first = memories[0].key;
    strip.place(first.display || first.thumb, STOP_PAIR, 'joint');

    // Each picked card becomes a plain photo that can fly into a window.
    const flyers = cards.map(({ card, mem }, i) => {
      const [x, y, w, hh, r] = SLOTS[i + Math.floor((5 - memories.length) / 2)] || SLOTS[i];
      const img = h('img.cover', { src: mem.key.thumb, alt: '', style: { ...box(x, y, w, hh), borderRadius: `${r}px` } });
      card.replaceWith(img);
      const seat = strip.place(mem.key.display || mem.key.thumb, 0, CATCHERS[i]);
      seat.style.opacity = 0;
      return { card: img, r, seat };
    });

    const driver = trainDriver({ strip, anchor: ANCHOR, footage: leaves });
    driver.set(ENTER);
    const dep = departure({
      strip,
      driver,
      cards: flyers,
      catchers: CATCHERS,
      stop: STOP,
      onDone: () => alive && go('ride', { stop: 0, arrived: true, footageAt: leaves.currentTime }),
    });
    const startAt = gsap.delayedCall(0.4, () => dep.start());
    return () => {
      startAt.kill();
      dep.kill();
      driver.stop();
    };
  }

  const navBar = nav(root, { back: () => go('map', { mode: 'empty' }) });

  return () => {
    alive = false;
    cleanupBoarding?.();
  };
}
