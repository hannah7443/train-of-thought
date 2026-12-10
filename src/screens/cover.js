// 1. Cover. Photos flash like the photo chooser and land on the 5 cover
// photos. A train (Figma `new-train-long` 68:139) rolls in underneath, and
// each photo drops into a window as that window comes past. The train then
// pulls away with them (the footage speeds up), and a later car slows and
// zooms to a stop on the title card (Figma `new-train-cover` 68:107).
// BOARD NOW is the first click.
import { gsap } from 'gsap';
import { h, box, footage, reducedMotion, ext } from '../lib/dom.js';
import { trainStrip, trainDriver, departure, PERIOD } from '../lib/train-pass.js';
import { COVER_PHOTOS, FLASH_POOL } from '../lib/cover-photos.js';
import { go } from '../main.js';
import { listJourneys } from '../lib/archive.js';

// Card slots, as in the photo chooser: x, y, w, h, radius
const SLOTS = [
  [50, 274, 212, 283, 25],
  [285, 275, 212, 282, 35],
  [520, 275, 212, 283, 28],
  [755, 261, 222, 296, 25],
  [1000, 258, 224, 299, 25],
];
// The window (in the front pair) each card joins. Chosen so that every
// window passes under its card at about the same point in the ride, so the
// photos board as the train comes in rather than waiting for the back of it.
const CATCHERS = ['big', 'joint', 'mirrorBig', 'mirrorDoor2', 'mirrorDoor1'];

// The car it stops on is pair STOP_PAIR. `u` is the screen x of that car's
// left edge, so zooming in keeps it steady.
const STOP_PAIR = -3;
const ANCHOR = STOP_PAIR * PERIOD;
const FRONT_AT = (x) => x + ANCHOR; // u when the front pair's car is at screen x (scale 1)
// nose just off screen left; with a wide window, further left still (its side extension is visible)
const enterAt = () => ({ u: FRONT_AT(-2800 - ext() - 40), y: 113, scale: 1 });
const STOP = { u: -429, y: 110, scale: 1.2336 }; // Figma `new-train-cover`, 30 px lower so no footage shows below the car

export default function cover(root) {
  const bg = footage('leaves', [-104, -19, 1426, 870]) // full height: no black strip at the bottom;
  const strip = trainStrip({ from: STOP_PAIR - 1, to: 0 }); // one extra car for wide windows
  const flyers = h('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none' } });

  const title = h('p.cover-title.shadow', { text: 'TRAIN OF THOUGHT' });
  const boardBtn = h('button.btn.cover-board', {
    type: 'button',
    text: 'BOARD NOW →',
    onclick: () => go('preview'), // first click: also where ambient audio would unlock
  });
  // Returning visitors with journeys kept on this device get two options.
  const board = h('div.cover-boards', {}, boardBtn);
  listJourneys().then((js) => {
    if (!js.length || !board.isConnected) return;
    boardBtn.textContent = 'BOARD A NEW TRAIN →';
    board.classList.add('two');
    const linesBtn = h('button.btn.cover-board', { type: 'button', text: `YOUR LINES (${js.length}) →`, onclick: () => go('map', { mode: 'empty' }) }); // straight to the kept map: no preview or upload
    board.append(linesBtn);
    // "Forget everything" (from the info card): back to the one option.
    document.addEventListener(
      'tot:archive-changed',
      () => {
        linesBtn.remove();
        board.classList.remove('two');
        boardBtn.textContent = 'BOARD NOW →';
      },
      { once: true }
    );
  });
  const skip = h('button.link.cover-skip', { type: 'button', text: 'skip', 'aria-label': 'Skip the intro' });
  root.append(bg, strip.el, flyers, title, board, skip);

  const seats = CATCHERS.map((w, i) => {
    const img = strip.place(COVER_PHOTOS[i], 0, w);
    img.style.opacity = 0;
    return img;
  });
  const driver = trainDriver({ strip, anchor: ANCHOR, footage: bg });

  let onKey = null;
  const showFinal = () => {
    gsap.set([title, board], { opacity: 1, y: 0 });
    skip.remove();
    if (onKey) window.removeEventListener('keydown', onKey);
  };

  if (reducedMotion()) {
    driver.set(STOP);
    driver.stop();
    showFinal();
    return;
  }

  gsap.set([title, board], { opacity: 0 });
  gsap.set(title, { y: 16 });
  driver.set(enterAt());
  driver.footageLinked = false; // footage only speeds up as the train leaves
  FLASH_POOL.forEach((src) => (new Image().src = src)); // preload what flashes past

  const cards = COVER_PHOTOS.map((src, i) => {
    const [x, y, w, hh, r] = SLOTS[i];
    const card = h('img.cover.cover-card', { src: FLASH_POOL[(i * 5 + 7) % FLASH_POOL.length], alt: '', style: { ...box(x, y, w, hh), borderRadius: `${r}px` } });
    flyers.append(card);
    return { card, src, r, seat: seats[i] };
  });

  const tl = gsap.timeline();
  let flashTimer = null;

  // 1. Cards rise in and flash through photos, landing left to right.
  tl.from(cards.map((c) => c.card), { y: 40, opacity: 0, duration: 0.5, stagger: 0.08 });
  tl.call(
    () => {
      const start = performance.now();
      const tick = () => {
        const t = performance.now() - start;
        let landed = 0;
        cards.forEach((c, i) => {
          if (t > 1100 + i * 260) {
            if (!c.card.src.endsWith(c.src)) c.card.src = c.src;
            landed++;
          } else c.card.src = FLASH_POOL[Math.floor(Math.random() * FLASH_POOL.length)];
        });
        if (landed < cards.length) flashTimer = setTimeout(tick, 75);
      };
      tick();
    },
    null,
    0
  );

  // 2–3. The train rolls in, the photos board, it pulls away, and a later car
  //      eases into the title frame.
  const ride = departure({
    strip,
    driver,
    cards,
    catchers: CATCHERS,
    stop: STOP,
    onFinal: (end, T) => {
      end.to(title, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, T - 0.5);
      end.to(board, { opacity: 1, duration: 0.6 }, T - 0.2);
    },
    onDone: showFinal,
  });
  tl.call(() => ride.start(), null, 1.9); // the train arrives as the last photos land

  const stopAll = () => {
    tl.kill();
    clearTimeout(flashTimer);
    ride.kill();
  };
  const skipToEnd = () => {
    tl.kill();
    clearTimeout(flashTimer);
    ride.skip();
  };
  skip.addEventListener('click', skipToEnd);
  onKey = (e) => {
    if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      skipToEnd();
    }
  };
  window.addEventListener('keydown', onKey);

  return () => {
    stopAll();
    driver.stop();
    window.removeEventListener('keydown', onKey);
  };
}
