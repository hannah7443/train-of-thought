/** h('div.a.b', { onclick, style: {...}, ...attrs }, ...children) */
export function h(sel, attrs = {}, ...children) {
  const [tag, ...classes] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Absolutely positioned box in stage units. */
export const box = (x, y, w, h) => ({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
/** Like box(), but widened by --ext on both sides (full-bleed backgrounds). */
export const bleedBox = (x, y, w, h) => ({
  left: `calc(${x}px - var(--ext, 0px))`,
  top: `${y}px`,
  width: `calc(${w}px + 2 * var(--ext, 0px))`,
  height: `${h}px`,
});
/** The current side extension, in stage px. */
export const ext = () => parseFloat(getComputedStyle(document.getElementById('stage')).getPropertyValue('--ext')) || 0;

export const svgNS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Background footage: a looping muted video over a still poster from Figma. */
export function footage(name, rect = [0, 0, 1280, 832], extra = {}) {
  const posters = { amber: '/media/figma/poster-amber.webp', teal: '/media/figma/poster-teal.webp', leaves: '/media/figma/poster-leaves.webp' };
  const [x, y, w, hh] = rect;
  const v = h('video.footage', {
    muted: true,
    autoplay: true,
    loop: true,
    playsinline: true,
    preload: 'auto',
    poster: posters[name],
    style: { ...bleedBox(x, y, w, hh), ...extra },
    'aria-hidden': 'true',
  });
  v.muted = true;
  // Hannah drops the compressed loops in /public/media; until then the poster shows.
  v.append(h('source', { src: `/media/footage-${name}.mp4`, type: 'video/mp4' }));
  return v;
}
