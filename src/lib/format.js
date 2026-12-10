const pad = (n) => String(n).padStart(2, '0');

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDayKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** 10.09 */
export const mmdd = (d) => `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
/** 10.09.26 */
export const mmddyy = (d) => `${mmdd(d)}.${pad(d.getFullYear() % 100)}`;
/** ['10','09','26'] */
export const dateParts = (d) => [pad(d.getMonth() + 1), pad(d.getDate()), pad(d.getFullYear() % 100)];

/** For the AI prompt: "Tuesday, November 24, 2026" and "6:07 PM" in the person's own time zone. */
export const longDate = (d) =>
  d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const clockTime = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** "−14 MIN", "+1 HR 5 MIN" for the filmstrip */
export function relShort(min) {
  const m = Math.round(min);
  if (m === 0) return '±0 MIN';
  const sign = m < 0 ? '−' : '+';
  const a = Math.abs(m);
  const h = Math.floor(a / 60);
  const r = a % 60;
  return `${sign}${h ? `${h} HR ` : ''}${r || !h ? `${r} MIN` : ''}`.trim();
}

export const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

/** "NOVEMBER – DECEMBER 2026", or "DECEMBER 2026 – JANUARY 2027" across a year */
export function monthSpan(first, last) {
  if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) {
    return `${MONTHS[first.getMonth()]} ${first.getFullYear()}`;
  }
  if (first.getFullYear() === last.getFullYear()) {
    return `${MONTHS[first.getMonth()]} – ${MONTHS[last.getMonth()]} ${last.getFullYear()}`;
  }
  return `${MONTHS[first.getMonth()]} ${first.getFullYear()} – ${MONTHS[last.getMonth()]} ${last.getFullYear()}`;
}

/** 11:42 */
export function mmss(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export const wordCount = (t) => (String(t || '').trim().match(/\S+/g) || []).length;
