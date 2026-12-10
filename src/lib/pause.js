// One switch for "the world holds still" (the info card is open): GSAP's
// global timeline pauses, so auto-advancing animations stop, and anything
// timing itself (the express countdown) subtracts pausedMs().
import { gsap } from 'gsap';

let paused = false;
let since = 0;
let total = 0;
const subs = new Set();

export const isPaused = () => paused;
/** Total time spent paused so far (ms), including a pause in progress. */
export const pausedMs = () => total + (paused ? performance.now() - since : 0);

export function setPaused(on) {
  if (on === paused) return;
  paused = on;
  if (on) {
    since = performance.now();
    gsap.globalTimeline.pause();
  } else {
    total += performance.now() - since;
    gsap.globalTimeline.resume();
  }
  subs.forEach((f) => f(on));
}

export const onPause = (f) => (subs.add(f), () => subs.delete(f));
