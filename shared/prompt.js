// Shared by the browser, the /api/describe function and the demo-caption script,
// so the person and the AI are always asked the exact same thing.

// One question per stop, in order. Same on both trains, and the AI gets the
// identical question for that stop. Edit freely (keep 5).
export const PROMPTS = [
  'WHY DID YOU TAKE THIS PICTURE?',
  'WHAT HAPPENED RIGHT AFTER THIS?',
  "WHO WAS THERE BUT ISN'T IN THE FRAME?",
  'WHAT DID THIS MOMENT SOUND LIKE?',
  'WHAT WOULD YOU HAVE FORGOTTEN WITHOUT THIS PHOTO?',
];

// The model is a single constant so it is easy to swap.
// claude-haiku-5-5 for the public link; claude-sonnet-5-5 for the critique demo.
export const MODEL = 'claude-haiku-5-5';

/**
 * The system prompt, filled in. This exact string is what "See the prompt" shows.
 * @param {{date:string, time:string, hasNeighbors:boolean, question:string}} o
 */
export function buildSystemPrompt({ date, time, hasNeighbors, question }) {
  const neighbors = hasNeighbors
    ? ', along with the photos they took just before and after it that day'
    : '';
  return (
    `You'll see a photo from someone's camera roll, taken on ${date} at ${time}${neighbors}.\n\n` +
    `Write a short memory of this moment for the person who took it, speaking to them as "you", ` +
    `the way a photo app's memories feature would describe their day back to them. ` +
    `Plain, warm, specific words, not flowery. Answer the same question they were asked: ${question}\n\n` +
    `You can't know for certain. Use every clue you have: what's in the photo, the time, ` +
    `and what the photos before and after show. Write your best guess as a memory, not as a ` +
    `list of observations, and don't hedge. Keep it under 60 words. Be specific. Don't make up names.`
  );
}

/** "14 minutes later", "1 hour 5 minutes earlier", "at the same minute" */
export function relativeLabel(minutes) {
  const m = Math.round(minutes);
  if (m === 0) return 'at the same minute';
  const abs = Math.abs(m);
  const h = Math.floor(abs / 60);
  const r = abs % 60;
  const parts = [];
  if (h) parts.push(`${h} hour${h > 1 ? 's' : ''}`);
  if (r || !h) parts.push(`${r} minute${r === 1 ? '' : 's'}`);
  return `${parts.join(' ')} ${m < 0 ? 'earlier' : 'later'}`;
}

/**
 * The text that goes before each image in the user message, in time order.
 * @param {{offsetMin:number, isKey:boolean}[]} photos
 */
export function imageLabels(photos, time) {
  return photos.map((p) =>
    p.isKey ? `The photo (taken at ${time}):` : `Taken ${relativeLabel(p.offsetMin)}:`
  );
}

/**
 * Human-readable version of everything sent, for "See the prompt".
 * Images are shown as placeholders; nothing else is left out.
 */
export function promptTranscript({ system, labels }) {
  const user = labels.map((l) => `${l}\n[image]`).join('\n\n');
  return `SYSTEM\n${system}\n\nUSER\n${user}`;
}
