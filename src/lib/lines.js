// Map lines as SVG: a 20px stroke painted with a photographic texture.
// Matches the Figma masks exactly (texture rect = object-fit: cover = "slice"),
// and keeps real <path>s for dash animation and getPointAtLength() later.
import { s } from './dom.js';

let uid = 0;

/** lines: [{ name, tex, img:[x,y,w,h], at:[x,y], d }] → <svg> */
export function linesSvg(lines, { className = 'map-lines', width = 1280, height = 832 } = {}) {
  const defs = s('defs');
  const svg = s('svg', {
    class: className,
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    'aria-hidden': 'true',
    style: 'position:absolute;left:0;top:0;overflow:visible',
  });
  svg.append(defs);
  for (const line of lines) {
    const id = `tex-${line.name}-${uid++}`;
    const [x, y, w, h] = line.img;
    defs.append(
      s(
        'pattern',
        { id, patternUnits: 'userSpaceOnUse', x, y, width: w, height: h },
        s('image', { href: line.tex, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'xMidYMid slice' })
      )
    );
    const path = s('path', {
      d: line.d,
      transform: `translate(${line.at[0]} ${line.at[1]})`,
      fill: 'none',
      stroke: `url(#${id})`,
      'stroke-width': 20,
      'data-line': line.name,
    });
    // The pattern is in user space of the path's own coordinates: undo the translate.
    defs.lastChild.setAttribute('patternTransform', `translate(${-line.at[0]} ${-line.at[1]})`);
    svg.append(path);
  }
  return svg;
}

/**
 * Where a line runs off the stage's left or right edge, carry it on in a
 * straight stub (same stroke and texture) so it reaches the window's edge
 * when the window is wider than the stage. Stubs are separate paths, so the
 * line's own length (dash draw-in, getPointAtLength) is unchanged.
 * Call once the svg is in the document. Returns the stubs.
 */
export function extendEnds(svg, { margin = 60, len = 2000, stageW = 1280 } = {}) {
  const stubs = [];
  for (const path of [...svg.querySelectorAll('path[data-line]')]) {
    const L = path.getTotalLength();
    if (!L) continue;
    const [ax, ay] = (path.getAttribute('transform') || '').match(/-?[\d.]+/g)?.map(Number) || [0, 0];
    const pt = (l) => path.getPointAtLength(Math.max(0, Math.min(L, l)));
    const dir = (a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const n = Math.hypot(dx, dy) || 1;
      return { x: dx / n, y: dy / n };
    };
    const ends = [
      { p: pt(0), d: dir(pt(4), pt(0)), which: 'start' }, // pointing out of the line
      { p: pt(L), d: dir(pt(L - 4), pt(L)), which: 'end' },
    ];
    for (const { p, d, which } of ends) {
      const sx = p.x + ax;
      const out = (sx < margin && d.x < -0.7) || (sx > stageW - margin && d.x > 0.7);
      if (!out) continue;
      const stub = path.cloneNode(false);
      stub.setAttribute('d', `M${p.x} ${p.y}L${p.x + d.x * len} ${p.y + d.y * len}`);
      stub.setAttribute('data-stub', which);
      stub.removeAttribute('style');
      path.before(stub);
      stubs.push(stub);
    }
  }
  return stubs;
}
