// Train car exteriors with transparent window cutouts (Figma Subtract layers).
// Whatever sits behind the car (footage, a photo) shows through the windows.
import { h, box } from './dom.js';

const F = '/media/figma';
const tilt = { transform: 'rotate(-0.18deg)' };

const piece = (src, x, y, w, hh) =>
  h('img.car-piece', { src, alt: '', draggable: 'false', style: { ...box(x, y, w, hh), ...tilt } });

/**
 * Ride car (frame `local` 59:3518 / `express` 59:3599).
 * Windows (stage units): door = narrow left, mid = prompt, right = photo.
 */
export const RIDE_WINDOWS = {
  door: { x: 91, y: 250, w: 173, h: 458 },
  mid: { x: 385, y: 254, w: 394, h: 341 },
  right: { x: 870, y: 254, w: 394, h: 341 },
};

export function rideCar() {
  return h(
    'div.car',
    {},
    piece(`${F}/car-b-body.webp`, -255.81, 130.53, 1073.013, 697.315),
    piece(`${F}/car-b-door.webp`, 815.5, 129.76, 486.8, 697.32)
  );
}

/** Chooser car (frame `chooser` 59:3638): three equal windows. */
export const CHOOSER_WINDOWS = {
  left: { x: 117, y: 232, w: 304, h: 264 },
  mid: { x: 491, y: 232, w: 303, h: 263 },
  right: { x: 865, y: 232, w: 303, h: 263 },
};

export function chooserCar() {
  return h(
    'div.car',
    {},
    piece(`${F}/chooser-body-left.webp`, -376, 138.18, 825.391, 536.396),
    piece(`${F}/chooser-win-left.webp`, 449.4, 137, 374.459, 536.396),
    piece(`${F}/chooser-win-right.webp`, 823, 137, 374.459, 536.396),
    piece(`${F}/chooser-body-right.webp`, 1195, 139, 825.391, 536.396)
  );
}
