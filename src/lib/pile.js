// A pile of cards: the first is in front. Clicking a card at the back lifts it
// out and lays it on top, putting the others behind it. Uses the Web
// Animations API, not GSAP, so it still moves while GSAP is paused (the ⓘ
// pop-up pauses it).
import { h, reducedMotion } from './dom.js';

/** cards: positioned wrapper elements, front first. Returns { bring, add, front, keyBtn }. */
export function pile(cards) {
  const order = [...cards];
  let busy = false;

  const apply = () => {
    order.forEach((c, i) => {
      c.style.zIndex = String(10 + order.length - i);
      c.classList.add('pile-card');
      c.classList.toggle('behind', i > 0);
      c.setAttribute('aria-hidden', i > 0 ? 'true' : 'false');
      c.querySelectorAll('button, a, textarea').forEach((b) => (b.tabIndex = i > 0 ? -1 : 0));
    });
    keyBtn.hidden = order.length < 2;
  };

  const bring = (c) => {
    if (busy || c === order[0] || !order.includes(c)) return;
    const swap = () => {
      order.splice(order.indexOf(c), 1);
      order.unshift(c);
      apply();
    };
    if (reducedMotion()) return swap();
    busy = true;
    // Out from behind (away from the front card), over it, and down on top.
    const a = c.getBoundingClientRect();
    const b = order[0].getBoundingClientRect();
    const dx = a.left + a.width / 2 < b.left + b.width / 2 ? -60 : 60;
    c.animate(
      [
        { translate: '0 0', scale: '1' },
        { translate: `${dx}px -40px`, scale: '1.03', offset: 0.4 },
        { translate: '0 0', scale: '1' },
      ],
      { duration: 600, easing: 'cubic-bezier(.3,.7,.3,1)' }
    );
    order[0].animate([{ scale: '1' }, { scale: '0.98' }, { scale: '1' }], { duration: 450, easing: 'ease-in-out' });
    setTimeout(swap, 240);
    setTimeout(() => (busy = false), 600);
  };

  const listen = (c) =>
    c.addEventListener(
      'click',
      (e) => {
        if (c === order[0]) return;
        e.stopPropagation();
        e.preventDefault();
        bring(c);
      },
      true // before the card's own handlers (a card at the back doesn't flip or press buttons)
    );

  // Keyboard: one button brings the next card forward.
  const keyBtn = h('button.sr-only', { type: 'button', text: 'Show the next card', onclick: () => bring(order[1]) });
  order.forEach(listen);
  apply();

  return {
    bring,
    front: () => order[0],
    keyBtn,
    /** Add a card at the back. */
    add(c) {
      order.push(c);
      listen(c);
      apply();
    },
  };
}
