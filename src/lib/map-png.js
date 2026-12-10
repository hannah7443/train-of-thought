// "SAVE YOUR MAP": the populated map drawn straight onto a canvas (not a
// screenshot): the textured lines, this month's stations and dates, the
// 5 photo windows, their kept captions (yours white, the AI's
// gray), and a footer. 2× the stage, so 2560 px wide.
import { LINES, DECOR_DOTS, MAP_BG } from './map-data.js';
import { mmdd } from './format.js';
import { SITE_URL } from './config.js';

const W = 1280;
const MAP_H = 832;
const STRIP_H = 380;
const FOOT_H = 64;
const H = MAP_H + STRIP_H + FOOT_H;
const SCALE = 2;
const BUBBLE = { w: 164, h: 157.699, tip: 80.85 };
const GEIST = '"Geist Sans"';
const MONO = '"IBM Plex Mono"';

const loadImg = (src) =>
  new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

function coverRect(img, x, y, w, h) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s;
  const ih = img.naturalHeight * s;
  return [x + (w - iw) / 2, y + (h - ih) / 2, iw, ih, s];
}

function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxW && line) {
        out.push(line);
        line = word;
      } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}

/**
 * month: 'YYYY-MM'; monthLabel: 'NOVEMBER 2026'; stations: this month's
 * [{x, y, lx, ly, date}]; memories, ride (the one whose captions show);
 * stationOfMem(mem) → {x, y} | null. Resolves to a PNG Blob.
 */
export async function renderMapPng({ monthLabel, stations, memories, ride, stationOfMem }) {
  await Promise.all([document.fonts.load(`20px ${GEIST}`), document.fonts.load(`20px ${MONO}`), document.fonts.ready]).catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // Map background and lines.
  const [bg, bubbleUp, bubbleDown, ...tex] = await Promise.all([
    loadImg(MAP_BG.src),
    loadImg('/media/figma/bubble.svg'),
    loadImg('/media/figma/bubble-down.svg'),
    ...LINES.map((l) => loadImg(l.tex)),
  ]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, MAP_H);
  ctx.clip();
  if (bg) {
    const [x, y, w, h] = MAP_BG.rect;
    const [dx, dy, dw, dh] = coverRect(bg, x, y, w, h);
    ctx.drawImage(bg, dx, dy, dw, dh);
  }
  LINES.forEach((line, k) => {
    const img = tex[k];
    const [px, py, pw, ph] = line.img;
    ctx.save();
    ctx.translate(line.at[0], line.at[1]);
    if (img) {
      const pat = ctx.createPattern(img, 'repeat');
      const [ox, oy, , , s] = coverRect(img, px, py, pw, ph);
      // The pattern lives in the map's space: undo the path's translate.
      pat.setTransform(new DOMMatrix().translate(ox - line.at[0], oy - line.at[1]).scale(s));
      ctx.strokeStyle = pat;
    } else ctx.strokeStyle = '#888';
    ctx.lineWidth = 20;
    ctx.stroke(new Path2D(line.d));
    ctx.restore();
  });

  // Decorative dots, this month's stations, dates.
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (const d of DECOR_DOTS) {
    ctx.beginPath();
    ctx.arc(d.x, d.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = `31px ${GEIST}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const st of stations) {
    ctx.beginPath();
    ctx.arc(st.x, st.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(st.lx, st.ly);
    ctx.rotate((-24.9 * Math.PI) / 180);
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 8;
    ctx.fillText(mmdd(st.date), 0, 0);
    ctx.restore();
  }

  // Photo windows (the speech-bubble mask), numbered to match the captions.
  const photos = await Promise.all(memories.map((m) => loadImg(m.key.display || m.key.thumb)));
  memories.forEach((mem, i) => {
    const st = stationOfMem(mem);
    const img = photos[i];
    if (!st || !img) return;
    const below = st.y - BUBBLE.h < 70;
    const x = st.x - BUBBLE.tip;
    const y = below ? st.y : st.y - BUBBLE.h;
    const off = document.createElement('canvas');
    off.width = Math.ceil(BUBBLE.w * SCALE);
    off.height = Math.ceil(BUBBLE.h * SCALE);
    const o = off.getContext('2d');
    o.scale(SCALE, SCALE);
    const [dx, dy, dw, dh] = coverRect(img, 0, 0, BUBBLE.w, BUBBLE.h);
    o.drawImage(img, dx, dy, dw, dh);
    const mask = below ? bubbleDown : bubbleUp;
    if (mask) {
      o.globalCompositeOperation = 'destination-in';
      o.drawImage(mask, 0, 0, BUBBLE.w, BUBBLE.h);
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(off, x, y, BUBBLE.w, BUBBLE.h);
    ctx.restore();
    // Number badge.
    const bx = x + 18;
    const by = below ? y + BUBBLE.h - 22 : y + 18;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(bx, by, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `16px ${MONO}`;
    ctx.fillText(String(i + 1), bx, by + 1);
  });

  // Month, top centre.
  ctx.font = `38px ${GEIST}`;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;
  ctx.fillText(monthLabel, W / 2, 44);
  ctx.restore();

  // Caption strip: one column per memory.
  const top = MAP_H;
  ctx.fillStyle = '#0b0b0b';
  ctx.fillRect(0, top, W, STRIP_H);
  const colW = W / memories.length;
  const pad = 18;
  memories.forEach((mem, i) => {
    const stop = ride.stops[i];
    const mine = stop.chosen === 'mine';
    const x = i * colW + pad;
    const maxW = colW - 2 * pad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    ctx.font = `20px ${MONO}`;
    ctx.fillText(`${i + 1}  ${mmdd(mem.date)}`, x, top + 40);
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = mine ? '#fff' : '#9a9a9a';
    ctx.fillText(mine ? 'YOUR OWN WORDS' : 'AI-GENERATED', x, top + 62);
    ctx.font = `16px ${GEIST}`;
    const text = (stop.caption || '').trim() || (mine ? '(You kept your own words, but wrote nothing.)' : '—');
    const lines = wrap(ctx, text, maxW);
    const maxLines = Math.floor((STRIP_H - 100) / 20);
    lines.slice(0, maxLines).forEach((l, k) => {
      const last = k === maxLines - 1 && lines.length > maxLines;
      ctx.fillText(last ? `${l.replace(/\s*\S*$/, '')} …` : l, x, top + 94 + k * 20);
    });
    if (i) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(i * colW, top + 20, 1, STRIP_H - 40);
    }
  });

  // Footer.
  const fy = MAP_H + STRIP_H;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, fy, W, FOOT_H);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, fy, W, 1);
  const kept = ride.stops.filter((x) => x.chosen === 'mine').length;
  const ai = ride.stops.length - kept;
  ctx.fillStyle = '#fff';
  ctx.font = `18px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`TRAIN OF THOUGHT · ${monthLabel} · KEPT ${kept} OF MINE, ${ai} OF THE AI'S`, 24, fy + FOOT_H / 2);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText(SITE_URL, W - 24, fy + FOOT_H / 2);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}
