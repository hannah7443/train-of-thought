// 7a. Local ride and 7b. Express ride (Figma `new local/express` 70:261).
// The new train car, standing still: left window = the question and the
// person's words, middle = the photo, right = the date (local) or the
// countdown (express) and the arrow on.
import { gsap } from 'gsap';
import { h, box, footage, reducedMotion, wait } from '../lib/dom.js';
import { standingTrain, rollTo, seekFootage, VIEWS } from '../lib/train-pass.js';
import { prepareMemory } from '../lib/photos.js';
import { dateParts, relShort, mmdd } from '../lib/format.js';
import { PROMPTS } from '../../shared/prompt.js';
import { isPaused, pausedMs } from '../lib/pause.js';
import { state, go, currentRide, nav } from '../main.js';

const SECONDS = 30;

// Left window: one writing panel fills it; the question at its top, the
// person's words below.
const INSET = 14;

export default function ride(root, { stop: i = 0, arrived = false, footageAt = 0 } = {}) {
  const ride = currentRide();
  const mem = state.memories[i];
  const rec = ride.stops[i];
  const express = ride.train === 'express';
  const timers = [];
  let alive = true;

  rec.enteredAt = performance.now();
  rec.pausedAt = pausedMs(); // info-card time isn't ride time
  ride.route.push(i);

  // Back to front: footage → photo (behind the glass) → car → window contents.
  const train = standingTrain(VIEWS.ride, mem.key.display || mem.key.thumb);
  const photo = train.photo;
  photo.alt = `Photo from ${mmdd(mem.date)}`;
  photo.classList.add('ride-photo');
  prepareMemory(mem).then(() => alive && mem.key.display && (photo.src = mem.key.display)).catch(() => {});
  const bg = footage('leaves', [-104, -19, 1426, 870]);
  seekFootage(bg, footageAt); // carry on the footage from the last train without a jump
  root.append(bg, train.el);
  if (state.demo) root.append(h('p.demo-badge', { text: 'SAMPLE PHOTOS' }));

  // Left window: the writing panel (an outline only, no tint over the footage).
  const L = train.rect('big');

  const panel = h('div.write-panel', { style: box(L.x + INSET, L.y + INSET, L.w - 2 * INSET, L.h - 2 * INSET) });
  const textBox = { left: `${L.x + INSET + 18}px`, width: `${L.w - 2 * INSET - 36}px` };
  const prompt = h('p.ride-q.shadow', { id: `q${i}`, text: PROMPTS[i], style: { ...textBox, top: `${L.y + INSET + 16}px` } });
  const area = h('textarea.write.ride-write', {
    'aria-labelledby': `q${i}`,
    placeholder: 'Write here...',
    spellcheck: 'true',
    'data-gramm': 'false', // keep writing-assistant badges off the window
    'data-gramm_editor': 'false',
    'data-enable-grammarly': 'false',
    style: textBox,
  });
  area.value = rec.mine || '';
  area.addEventListener('input', () => (rec.mine = area.value));
  area.addEventListener('focus', () => panel.classList.add('focus'));
  area.addEventListener('blur', () => panel.classList.remove('focus'));
  // The words fill the panel under the question (express leaves room for Generate summary).
  const fill = (el) => {
    const top = prompt.offsetTop + prompt.offsetHeight + 8;
    const bottom = L.y + L.h - INSET - (express ? 44 : 8);
    gsap.set(el, { top, height: bottom - top });
  };
  root.append(panel, prompt, area);
  fill(area);

  // The memory's other photos (the same ones the AI sees), on the car body under the photo.
  const P = train.rect('joint');
  if (mem.photos.length > 1) {
    const film = h('div.film', { style: { left: `${P.x}px`, width: `${P.w}px`, top: `${P.y + P.h + 20}px` } });
    for (const m of mem.photos) {
      film.append(
        h(
          `button${m.isKey ? '.key' : ''}`,
          { type: 'button', 'aria-label': m.isKey ? 'This photo' : `Photo taken ${relShort(m.offsetMin)}`, onclick: () => lightbox(root, m) },
          h('img', { src: m.photo.thumb, alt: '' })
        )
      );
    }
    root.append(film);
  }
  // "1/5", set vertically on the car body left of the window (above the back arrow).
  const M = train.rect('mirrorBig');
  const sideL = `${L.x - 40}px`;
  const arrowTop = `${L.y + L.h * 0.755}px`;
  root.append(
    h('p.stop-meter.shadow', {
      'aria-label': `Stop ${i + 1} of ${state.memories.length}, ${ride.train} train`,
      text: `${i + 1}/${state.memories.length}`,
      style: { left: sideL, top: `${L.y + L.h * 0.49}px` },
    })
  );

  // Leaving: the words fade, this car pulls away and the next screen's car
  // rolls in (the chooser's, or another stop's when going back).
  let leaving = false;
  let killRoll = null;
  const leave = (to) => {
    if (leaving) return;
    leaving = true;
    rec.ms += performance.now() - rec.enteredAt - (pausedMs() - (rec.pausedAt || 0));
    // 'chooser' = on to this stop's comparator; 'back' = the previous stop's
    // comparator, to change what was kept there (the train runs the other way).
    const back = to === 'back';
    const stopTo = back ? i - 1 : i;
    const target = (extra = {}) => go('chooser', { stop: stopTo, ...extra });
    if (reducedMotion()) return target();
    root.querySelectorAll('button, textarea').forEach((el) => (el.disabled = true));
    const nextMem = state.memories[stopTo];
    gsap.to(root.querySelectorAll('.screen > :not(video):not(.train-strip), .write-panel, .ride-q, .ride-write, .ai-label, .ai-text, .ride-date, .ride-count, .gen-btn, .ride-arrow, .film, .stop-meter, .demo-badge'), { opacity: 0, duration: 0.3 });
    gsap.delayedCall(0.3, () => {
      if (!alive) return;
      killRoll = rollTo({
        standing: train,
        fromView: VIEWS.ride,
        toView: VIEWS.chooser,
        toSrc: nextMem.key.display || nextMem.key.thumb,
        footage: bg,
        dir: back ? -1 : 1,
        onArrive: () => alive && target({ arrived: true, footageAt: bg.currentTime }),
      });
    });
  };

  // Right window: arrows (Figma's ">" at 1179, 471).
  // Arrows sit on the car body either side of the three windows.
  const arrow = (dir, label, onclick) =>
    h(
      `button.ride-arrow.ride-${dir}`,
      { type: 'button', 'aria-label': label, onclick, style: { top: arrowTop, left: dir === 'next' ? `${M.x + M.w + 12}px` : sideL } },
      h('img', { src: '/media/figma/arrow-next.svg', alt: '' })
    );
  const next = arrow('next', express ? 'Next stop' : 'Next', () => (express ? advance() : leave('chooser')));
  root.append(next);

  let advance = null;
  if (!express) {
    // LOCAL: the date, stacked; back and forward.
    const [mm, dd, yy] = dateParts(mem.date);
    root.append(
      h(
        'p.ride-date.shadow',
        { 'aria-label': `Date ${mm}/${dd}/${yy}`, style: { left: `${M.x + M.w / 2 - 50}px`, top: `${M.y + 40}px` } },
        h('span', { text: mm }),
        h('span', { text: dd }),
        h('span', { text: yy })
      )
    );
    if (i > 0) root.append(arrow('back', 'Back to the previous stop, to change what you kept', () => leave('back')));
    setTimeout(() => alive && area.focus({ preventScroll: true }), 50);
  } else {
    advance = expressStop({ root, area, M, rec, i, leave, timers, isAlive: () => alive });
  }

  // Coming straight from the boarding train the car and photo are already
  // there; only the words fade in.
  const words = [...root.querySelectorAll('.write-panel, .ride-q, .ride-write, .ride-date, .ride-count, .gen-btn, .ride-arrow, .film, .stop-meter')];
  if (!reducedMotion()) gsap.from(arrived ? words : [photo, ...words], { opacity: 0, duration: 0.6, stagger: arrived ? 0.03 : 0 });

  // Back from the first stop = choose a train again; HOME everywhere.
  nav(root, { back: i === 0 ? () => go('map', { mode: 'empty' }) : null, myMap: true });

  return () => {
    alive = false;
    timers.forEach(clearInterval);
    killRoll?.();
  };
}

function expressStop({ root, area, M, rec, i, leave, timers, isAlive }) {
  // EXPRESS: the countdown takes the date's place, at the top of the right window.
  const clock = h('span.clock', { text: `0:${SECONDS}` });
  const count = h(
    'div.ride-count.shadow',
    { role: 'timer', 'aria-live': 'off', style: { left: `${M.x + INSET + 18}px`, top: `${M.y + INSET + 16}px`, width: `${M.w - 2 * INSET - 36}px` } },
    clock,
    h('span.left', { text: ' LEFT' })
  );
  const gen = h('button.btn.gen-btn', { type: 'button', text: 'Generate summary...', style: { left: area.style.left, width: area.style.width } });
  gen.style.top = `${parseFloat(area.style.top) + parseFloat(area.style.height) + 6}px`;
  root.append(count, gen);

  // Time while the info card is open doesn't count (pausedMs grows then).
  const start = performance.now();
  const paused0 = pausedMs();
  const elapsed = () => performance.now() - start - (pausedMs() - paused0);
  let done = false;

  const advance = () => {
    if (!done) rec.leftWithMs = Math.max(0, SECONDS * 1000 - elapsed());
    done = true;
    leave('chooser');
  };

  // The AI's words go in their own box in the right window, under the
  // countdown. What the person wrote stays where it is, still editable.
  async function fillWithAi() {
    if (rec.aiShown) return;
    rec.aiShown = true;
    gen.disabled = true;
    gen.textContent = 'Generating summary...';
    const top = M.y + INSET + 64;
    const panel = h('div.write-panel.ai-panel', { style: box(M.x + INSET, top, M.w - 2 * INSET, M.y + M.h - INSET - top) });
    const label = h('p.ai-label.shadow', { text: 'AI SUMMARY', style: { left: count.style.left, top: `${top + 16}px` } });
    const text = h('div.ai-text.ride-write', {
      'aria-live': 'polite',
      style: { left: count.style.left, width: count.style.width, top: `${top + 48}px`, height: `${M.y + M.h - INSET - top - 60}px` },
    });
    root.append(panel, label, text);
    if (!reducedMotion()) gsap.from([panel, label, text], { opacity: 0, duration: 0.4 });
    const res = await state.aiResults[i];
    if (!isAlive()) return;
    gen.remove();
    if (res.error) text.classList.add('muted');
    await typeOut(text, res.error || res.text, isAlive);
  }

  gen.addEventListener('click', () => {
    rec.usedGenerate = true;
    fillWithAi();
  });

  const t = setInterval(() => {
    if (!isAlive()) return;
    if (isPaused()) return;
    const left = Math.max(0, SECONDS - elapsed() / 1000);
    const secs = Math.ceil(left);
    clock.textContent = `0:${String(secs).padStart(2, '0')}`;
    count.classList.toggle('low', secs <= 5);
    count.setAttribute('aria-label', `${secs} seconds left`);
    if (left <= 0) {
      clearInterval(t);
      done = true;
      rec.leftWithMs = 0;
      area.disabled = true;
      // Time's up: the AI's version comes in anyway, then the train moves on.
      const was = rec.aiShown;
      fillWithAi().then(() => wait(was ? 800 : 2500)).then(() => {
        if (isAlive()) leave('chooser');
      });
    }
  }, 200);
  timers.push(t);
  setTimeout(() => isAlive() && area.focus({ preventScroll: true }), 50);
  return advance;
}

/** Type text into an element; instant with reduced motion. */
export async function typeOut(el, text, isAlive = () => true, cps = 55) {
  if (reducedMotion()) {
    el.textContent += text;
    return;
  }
  for (let k = 0; k < text.length; k++) {
    if (!isAlive()) return;
    el.textContent += text[k];
    if (k % 2 === 0) await wait(2000 / cps);
  }
}

function lightbox(root, m) {
  const src = m.isKey ? m.photo.display || m.photo.thumb : m.photo.aiSmall ? `data:image/jpeg;base64,${m.photo.aiSmall}` : m.photo.thumb;
  const lb = h(
    'div.lightbox',
    { role: 'dialog', 'aria-label': 'Photo', onclick: () => lb.remove() },
    h('img', { src, alt: '' }),
    h('p.shadow', { text: m.isKey ? 'THE PHOTO' : relShort(m.offsetMin) })
  );
  const esc = (e) => e.key === 'Escape' && (lb.remove(), window.removeEventListener('keydown', esc));
  window.addEventListener('keydown', esc);
  root.append(lb);
  if (!reducedMotion()) gsap.from(lb.querySelector('img'), { scale: 0.6, opacity: 0, duration: 0.3 });
  setTimeout(() => lb.isConnected && lb.remove(), 4000);
}
