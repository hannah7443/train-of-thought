// ⓘ on every screen, and the about card (Figma 77:945 front "about this
// project", 77:954 back "about the artist"). The same card is used by the ⓘ
// pop-up and on the end-of-the-line screen (aboutCard()). While the pop-up is
// open the world holds still (see pause.js).
import { h } from '../lib/dom.js';
import { setPaused } from '../lib/pause.js';
import { ABOUT_PROJECT, ABOUT_ARTIST } from '../content/about.js';
import { listJourneys, downloadArchive, forgetEverything } from '../lib/archive.js';
import { pile } from '../lib/pile.js';
import { MONTHS } from '../lib/format.js';

export const ABOUT = { x: 191, y: 168, w: 898, h: 495 };
let open = null; // { close }

/** The ⓘ button, fixed in the window's top-right corner (outside the stage). */
export function mountInfoButton() {
  const btn = h('button.info-btn', { type: 'button', text: 'ⓘ', 'aria-label': 'About this project', 'aria-haspopup': 'dialog' });
  btn.addEventListener('click', () => (open ? open.close() : openInfo()));
  document.body.append(btn);
  return btn;
}

export const infoOpen = () => !!open;
export function closeInfo() {
  open?.close({ instant: true });
}

const rich = (paras) =>
  paras.map((pieces) =>
    h(
      'p',
      {},
      ...pieces.map((x) => {
        if (typeof x === 'string') return x;
        if (x.i) return h('em', { text: x.i });
        if (x.b) return h('strong', { text: x.b });
        if (x.a) return h('a', { href: x.a, target: '_blank', rel: 'noopener', text: x.a, onclick: (e) => e.stopPropagation() });
        return '';
      })
    )
  );

/**
 * The about card itself: 898×495, front and back, flips on click (or FLIP ↻).
 * Returns { el, flip, setSide, faces }. Position and size the el yourself.
 */
export function aboutCard({ side = 'project' } = {}) {
  const flipBtn = () => h('button.card-flip.info-flip', { type: 'button', text: 'FLIP ↻', onclick: (e) => (e.stopPropagation(), api.flip()) });
  const front = h(
    'div.card-face.mc-face.info-face.info-front',
    { role: 'group', 'aria-label': 'About this project' },
    h('img.mc-bg', { src: '/media/figma/card-subway.webp', alt: '' }),
    h('p.info-privacy', { text: ABOUT_PROJECT.privacy }),
    h('div.info-body.project', {}, ...rich(ABOUT_PROJECT.body)),
    h('div.mc-band.wide'),
    h('h2.info-band', { text: ABOUT_PROJECT.band }),
    flipBtn()
  );
  const back = h(
    'div.card-face.card-back.mc-face.info-face.info-back',
    { role: 'group', 'aria-label': 'About the artist' },
    h('img.mc-bg', { src: '/media/figma/card-subway.webp', alt: '' }),
    h('div.info-body.artist', {}, ...rich(ABOUT_ARTIST.body)),
    h('div.mc-band.wide'),
    h('h2.info-band', { text: ABOUT_ARTIST.band }),
    flipBtn()
  );
  const inner = h('div.card-inner', {}, front, back);
  const el = h('div.card3d.info-card', { style: { width: `${ABOUT.w}px`, height: `${ABOUT.h}px` } }, inner);
  // Clicking the card itself (not a link or button) flips it.
  inner.addEventListener('click', (e) => !e.target.closest('a, button') && api.flip());

  const api = {
    el,
    faces: { front, back },
    flipped: false,
    setSide(artist) {
      api.flipped = artist;
      el.classList.toggle('flipped', artist);
      front.inert = artist;
      back.inert = !artist;
    },
    flip() {
      api.setSide(!api.flipped);
      (api.flipped ? back : front).querySelector('.info-flip').focus({ preventScroll: true });
    },
  };
  api.setSide(side === 'artist');
  return api;
}

const monthName = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return `${MONTHS[mo - 1].charAt(0)}${MONTHS[mo - 1].slice(1).toLowerCase()} ${y}`;
};

/**
 * YOUR DATA: its own card, same look as the about card (898×495, one side):
 * what's kept on this device, and the controls to take it or forget it.
 */
export function dataCard() {
  const body = h('div.info-body.data');
  const face = h(
    'div.card-face.mc-face.info-face.data-face',
    { role: 'group', 'aria-label': 'Your data' },
    h('img.mc-bg', { src: '/media/figma/card-subway.webp', alt: '' }),
    body,
    h('div.mc-band.wide'),
    h('h2.info-band', { text: 'YOUR DATA' })
  );
  const el = h('div.card3d.info-card.data-card', { style: { width: `${ABOUT.w}px`, height: `${ABOUT.h}px` } }, h('div.card-inner', {}, face));
  fillData(body);
  return { el };
}

async function fillData(data) {
  const js = await listJourneys();
  if (!js.length) {
    data.replaceChildren(h('p', { text: 'Nothing is kept on this device.' }));
    return;
  }
  const months = [...new Set(js.map((j) => j.month))].sort().map(monthName);
  const status = h('p', { text: `${js.length} journey${js.length > 1 ? 's' : ''} kept on this device: ${months.join(', ')}.` });
  const dl = h('button.link.info-data-btn', { type: 'button', text: 'Download my archive' });
  const forget = h('button.link.info-data-btn', { type: 'button', text: 'Forget everything' });
  const row = h('div.info-data-row', {}, dl, forget);
  dl.addEventListener('click', async (e) => {
    e.stopPropagation();
    dl.disabled = true;
    dl.textContent = 'Packing…';
    try {
      await downloadArchive();
      dl.textContent = 'Downloaded ✓';
    } catch {
      dl.textContent = "Couldn't make the archive";
    }
  });
  forget.addEventListener('click', (e) => {
    e.stopPropagation();
    // Confirm step, in place (no browser dialog).
    const yes = h('button.link.info-data-btn.danger', { type: 'button', text: 'Yes, forget everything' });
    const no = h('button.link.info-data-btn', { type: 'button', text: 'Cancel' });
    status.textContent = "This can't be undone. Delete every kept journey, its photos and words?";
    row.replaceChildren(yes, no);
    yes.focus({ preventScroll: true });
    no.addEventListener('click', (ev) => {
      ev.stopPropagation();
      fillData(data);
    });
    yes.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      await forgetEverything().catch(() => {});
      status.textContent = 'Everything on this device is forgotten.';
      row.replaceChildren();
      note.remove();
      document.dispatchEvent(new CustomEvent('tot:archive-changed'));
    });
  });
  const note = h('p', { text: 'Your journeys (photos, the words you kept, and your maps) are saved only in this browser. Nothing is uploaded.' });
  data.replaceChildren(note, status, row);
}

/**
 * Open the ⓘ pop-up. side: 'project' (front), 'artist' (back) or 'data'
 * (the YOUR DATA card brought forward).
 * onClose runs after it has gone.
 */
export function openInfo({ side = 'project', onClose } = {}) {
  if (open) return;
  const stage = document.getElementById('stage');
  const screen = stage.querySelector('.screen');
  const opener = document.querySelector('.info-btn');
  const returnTo = document.activeElement;

  const about = aboutCard({ side: side === 'artist' ? 'artist' : 'project' });
  const card = about.el;
  Object.assign(card.style, { left: `calc(${ABOUT.x}px + var(--ext, 0px))`, top: `${ABOUT.y}px` });
  const closeBtn = h('button.info-close', {
    type: 'button',
    text: '✕',
    'aria-label': 'Close',
    style: { left: `calc(${ABOUT.x + ABOUT.w - 56}px + var(--ext, 0px))`, top: `${ABOUT.y + 16}px` },
    onclick: (e) => (e.stopPropagation(), close()),
  });
  const overlay = h('div.info-overlay', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'About Train of Thought', tabindex: '-1' }, card, closeBtn);
  overlay.addEventListener('click', (e) => e.target === overlay && close());
  const cards = pile([card]);
  overlay.append(cards.keyBtn);
  // YOUR DATA lies behind the about card, once something is kept on this device.
  listJourneys().then((js) => {
    if (!js.length || !overlay.isConnected) return;
    const data = dataCard().el;
    Object.assign(data.style, { left: `calc(${ABOUT.x + 46}px + var(--ext, 0px))`, top: `${ABOUT.y + 44}px`, rotate: '2.4deg' });
    card.before(data);
    cards.add(data);
    if (side === 'data') cards.bring(data);
  });

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  function close({ instant = false } = {}) {
    if (!open) return;
    open = null;
    window.removeEventListener('keydown', onKey, true);
    if (screen) screen.inert = false;
    setPaused(false);
    const done = () => {
      overlay.remove();
      onClose?.();
    };
    if (instant) done();
    else {
      overlay.classList.remove('shown');
      setTimeout(done, 320);
    }
    (opener || returnTo)?.focus?.({ preventScroll: true });
  }

  open = { close };
  stage.append(overlay);
  if (screen) screen.inert = true;
  setPaused(true);
  window.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => overlay.classList.add('shown'));
  overlay.focus({ preventScroll: true });
  return close;
}
