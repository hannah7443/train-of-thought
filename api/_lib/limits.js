// Cost guards for a publicly posted link.
//
// Counters live in Upstash Redis when its env vars are set (recommended for the
// public link: add the Upstash integration in Vercel). Without it, counters are
// kept in this function instance's memory, which is best effort only: Vercel
// can run several instances. The Anthropic console's monthly spend limit is the
// hard backstop either way.
import crypto from 'node:crypto';

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const CALLS_PER_SESSION = 5;
const PER_IP_PER_MINUTE = Number(process.env.PER_IP_PER_MINUTE || 30); // a class on one campus Wi-Fi shares an IP
const SESSIONS_PER_IP_PER_HOUR = Number(process.env.SESSIONS_PER_IP_PER_HOUR || 60);
const DAILY_CALL_LIMIT = Number(process.env.DAILY_CALL_LIMIT || 500);
const SESSION_TTL_S = 6 * 60 * 60;

const mem = new Map(); // key -> { n, exp }

async function incr(key, ttlSeconds) {
  if (REDIS_URL && REDIS_TOKEN) {
    const r = await fetch(`${REDIS_URL}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(ttlSeconds), 'NX'],
      ]),
    });
    if (!r.ok) throw new Error(`redis ${r.status}`);
    const out = await r.json();
    return Number(out[0].result);
  }
  const now = Date.now();
  const cur = mem.get(key);
  if (!cur || cur.exp < now) {
    mem.set(key, { n: 1, exp: now + ttlSeconds * 1000 });
    return 1;
  }
  cur.n += 1;
  return cur.n;
}

function secret() {
  // SESSION_SECRET is preferred; otherwise derive one from the API key (never sent anywhere).
  const base = process.env.SESSION_SECRET || process.env.AI_API_KEY || 'dev-only-secret';
  return crypto.createHash('sha256').update(`tot-session:${base}`).digest();
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '');
  return fwd.split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}

/** Mint a signed session token: sid.exp.sig */
export async function mintSession(ip) {
  const n = await incr(`sess:${ip}:${hourKey()}`, 3600);
  if (n > SESSIONS_PER_IP_PER_HOUR) return { error: 429 };
  const sid = crypto.randomBytes(12).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_S;
  const payload = `${sid}.${exp}`;
  return { token: `${payload}.${sign(payload)}` };
}

export function verifySession(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [sid, exp, sig] = parts;
  const expect = sign(`${sid}.${exp}`);
  if (sig.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  return sid;
}

/**
 * Check every limit for one describe call. Returns null if allowed,
 * otherwise { status, message }.
 */
export async function checkCall({ ip, sid }) {
  const perMin = await incr(`ip:${ip}:${minuteKey()}`, 70);
  if (perMin > PER_IP_PER_MINUTE) return { status: 429, message: 'Too many requests. Wait a minute.' };

  const perSession = await incr(`sid:${sid}`, SESSION_TTL_S);
  if (perSession > CALLS_PER_SESSION) return { status: 429, message: 'This ride has used its 5 descriptions.' };

  const today = await incr(`day:${dayKey()}`, 2 * 86400);
  if (today > DAILY_CALL_LIMIT) return { status: 503, message: 'sold out' };
  return null;
}

const minuteKey = () => Math.floor(Date.now() / 60000);
const hourKey = () => Math.floor(Date.now() / 3600000);
const dayKey = () => new Date().toISOString().slice(0, 10);
