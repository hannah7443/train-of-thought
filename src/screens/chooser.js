// 8. Chooser (Figma `new comparator` 68:139): the new train car, standing
// still. Left window = yours, middle = the photo, right = the AI's. The kept
// text becomes the station's caption.
import { gsap } from 'gsap';
import { h, box, footage, reducedMotion } from '../lib/dom.js';
import { standingTrain, rollTo, seekFootage, VIEWS } from '../lib/train-pass.js';
import { mmdd, longDate, clockTime } from '../lib/format.js';
import { PROMPTS, buildSystemPrompt, imageLabels, promptTranscript } from '../../shared/prompt.js';
import { state, go, currentRide, nav } from '../main.js';

export default function chooser(root, { stop: i = 0, footageAt = 0 } = {}) {
  const ride = currentRide();
  const mem = state.memories[i];
  const rec = ride.stops[i];
  let alive = true;
  const mine = (rec.mine || '').trim();

  const train = standingTrain(VIEWS.chooser, mem.key.display || mem.key.thumb);
  train.photo.alt = `Photo from ${mmdd(mem.date)}`;
  const bg = footage('leaves', [-104, -19, 1426, 870]);
  seekFootage(bg, footageAt);
  root.append(
    bg,
    train.el,
    h('p.choose-title.shadow', { text: 'WHICH BEST DESCRIBES THIS MEMORY?' })
  );
  if (state.demo) root.append(h('p.demo-badge', { text: 'SAMPLE PHOTOS' }));

  let killRoll = null;
  let kept = false;
  const keep = (which, text) => {
    if (kept) return;
    kept = true;
    rec.chosen = which;
    rec.caption = text;
    const next = i + 1;
    if (next >= state.memories.length) {
      ride.endedAt = performance.now();
      return go('map', { mode: 'populated' });
    }
    if (reducedMotion()) return go('ride', { stop: next });
    // The car pulls away and the next stop's car rolls in.
    root.querySelectorAll('button').forEach((b) => (b.disabled = true));
    gsap.to(root.querySelectorAll('.screen > :not(video):not(.train-strip)'), { opacity: 0, duration: 0.3 });
    gsap.to(root.querySelectorAll('.win-tint'), { opacity: 0, duration: 0.3 });
    const nm = state.memories[next];
    gsap.delayedCall(0.3, () => {
      if (!alive) return;
      killRoll = rollTo({
        standing: train,
        fromView: VIEWS.chooser,
        toView: VIEWS.ride,
        toSrc: nm.key.display || nm.key.thumb,
        footage: bg,
        onArrive: () => alive && go('ride', { stop: next, arrived: true, footageAt: bg.currentTime }),
      });
    });
  };

  // A window-shaped button: the label (where Figma puts it), the text below.
  // Its tint sits behind the glass; hovering deepens it.
  const windowButton = (rect, label, body, side) => {
    const tint = train.strip.placeEl(h('div.win-tint'), 0, side === 'left' ? 'big' : 'mirrorBig');
    const btn = h(
      `button.win-btn.win-${side}`,
      { type: 'button', style: { ...box(rect.x + 6, rect.y + 6, rect.w - 12, rect.h - 12), position: 'absolute' } },
      h('span.win-label.shadow', { text: label }),
      h('div.win-body', {}, body),
      h('span.keep-hint', { text: 'KEEP THIS ONE' })
    );
    const on = () => !btn.disabled && tint.classList.add('on');
    const off = () => tint.classList.remove('on');
    btn.addEventListener('pointerenter', on);
    btn.addEventListener('pointerleave', off);
    btn.addEventListener('focus', on);
    btn.addEventListener('blur', off);
    return btn;
  };

  // Left: yours.
  const yoursBody = mine
    ? h('span', { text: mine })
    : h('span.muted', { text: ride.train === 'express' ? "You didn't write anything for this one." : 'You left this one blank.' });
  const yours = windowButton(train.rect('big'), 'YOUR SUMMARY', yoursBody, 'left');
  yours.setAttribute('aria-label', mine ? `Keep your summary: ${mine}` : 'Keep your summary (blank)');
  yours.addEventListener('click', () => keep('mine', mine));

  // Right: the AI's (fetched when the stops were picked; may still be on its way).
  const aiBody = h('span.muted', { text: 'The AI is still writing…' });
  const theirs = windowButton(train.rect('mirrorBig'), 'AI SUMMARY', aiBody, 'right');
  theirs.disabled = true;
  theirs.setAttribute('aria-label', 'The AI summary is loading');
  root.append(yours, theirs);
  // Back here from the next stop: show what was kept last time.
  if (rec.chosen) {
    const was = rec.chosen === 'mine' ? yours : theirs;
    was.classList.add('was-kept');
    was.querySelector('.keep-hint').textContent = 'KEPT · CLICK THE OTHER TO SWAP';
    (rec.chosen === 'mine' ? theirs : yours).querySelector('.keep-hint').textContent = 'KEEP THIS ONE INSTEAD';
  }

  // LOCAL: "<" goes back to the page you were just on, this stop's writing
  // page (the train runs the other way). Express only goes forward.
  if (ride.train === 'local') {
    root.append(
      h(
        'button.ride-arrow.ride-back.choose-back',
        { type: 'button', 'aria-label': 'Back to your writing for this stop', onclick: () => backToRide() },
        h('img', { src: '/media/figma/arrow-next.svg', alt: '' })
      )
    );
  }
  const backToRide = () => {
    if (kept) return;
    kept = true;
    if (reducedMotion()) return go('ride', { stop: i });
    root.querySelectorAll('button').forEach((b) => (b.disabled = true));
    gsap.to(root.querySelectorAll('.screen > :not(video):not(.train-strip)'), { opacity: 0, duration: 0.3 });
    gsap.to(root.querySelectorAll('.win-tint'), { opacity: 0, duration: 0.3 });
    gsap.delayedCall(0.3, () => {
      if (!alive) return;
      killRoll = rollTo({
        standing: train,
        fromView: VIEWS.chooser,
        toView: VIEWS.ride,
        toSrc: mem.key.display || mem.key.thumb,
        footage: bg,
        dir: -1,
        onArrive: () => alive && go('ride', { stop: i, arrived: true, footageAt: bg.currentTime }),
      });
    });
  };

  // "See the prompt": exactly what was sent for this photo. Under the car.
  const local = promptTranscript({
    system: buildSystemPrompt({ date: longDate(mem.date), time: clockTime(mem.date), hasNeighbors: mem.photos.length > 1, question: PROMPTS[i] }),
    labels: imageLabels(mem.photos, clockTime(mem.date)),
  });
  let shownPrompt = local;
  let failed = false;
  const R = train.rect('mirrorBig');
  root.append(
    h('button.link.see-prompt', {
      type: 'button',
      style: { left: `${R.x}px`, width: `${R.w}px` },
      text: 'See the prompt',
      onclick: () => promptModal(root, shownPrompt, mem.photos.length, failed),
    }),
    h('p.t-small.shadow.choose-meta', { 'aria-label': `Stop ${i + 1} of ${state.memories.length}`, text: `${i + 1}/${state.memories.length}` })
  );

  state.aiResults[i].then((res) => {
    if (!alive) return;
    if (res.prompt) shownPrompt = res.prompt;
    if (res.error) {
      failed = true;
      aiBody.textContent = res.error;
      theirs.setAttribute('aria-label', res.error);
      return;
    }
    aiBody.className = '';
    aiBody.textContent = res.text;
    theirs.disabled = false;
    theirs.setAttribute('aria-label', `Keep the AI summary: ${res.text}`);
    theirs.addEventListener('click', () => keep('ai', res.text));
    if (!reducedMotion()) gsap.from(aiBody, { opacity: 0, duration: 0.5 });
  });

  if (!reducedMotion()) gsap.from([yours, theirs], { opacity: 0, y: 10, duration: 0.5, stagger: 0.1 });
  nav(root, { myMap: true });

  return () => {
    alive = false;
    killRoll?.();
  };
}

function promptModal(root, text, n, failed) {
  const close = () => (m.remove(), window.removeEventListener('keydown', esc));
  const esc = (e) => e.key === 'Escape' && close();
  const m = h(
    'div.prompt-modal',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The prompt sent to the AI', onclick: (e) => e.target === m && close() },
    h(
      'div.sheet',
      {},
      h('h2', { text: 'THE PROMPT' }),
      h('p.note', {
        text: failed
          ? `This is the prompt for this stop, with the same ${n === 1 ? 'photo' : `${n} photos`} you saw. No answer came back, so nothing is shown in its place.`
          : `Sent once, unedited, with the same ${n === 1 ? 'photo' : `${n} photos`} you saw. The first answer is the one shown. Nothing is saved.`,
      }),
      h('pre', { text }),
      h('button.btn', { type: 'button', text: '[ CLOSE ]', onclick: close })
    )
  );
  window.addEventListener('keydown', esc);
  root.append(m);
  m.querySelector('button').focus();
}
