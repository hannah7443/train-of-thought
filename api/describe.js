// POST /api/describe
//   { action: "session" }                      -> { token }
//   { token, questionIndex, date, time, photos } -> { text, prompt }
//
// The API key lives only in Vercel env vars (AI_API_KEY). Nothing is stored:
// photos are passed to the model and dropped when the request ends.
import { describe, parseInput, InputError } from './_lib/describe-core.js';
import { clientIp, mintSession, verifySession, checkCall } from './_lib/limits.js';

export const config = { maxDuration: 15 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'AI_API_KEY is not set' });

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Bad JSON' });
    }
  }
  const ip = clientIp(req);

  try {
    if (body?.action === 'session') {
      const s = await mintSession(ip);
      if (s.error) return res.status(429).json({ error: 'Too many rides from here. Try later.' });
      return res.status(200).json({ token: s.token });
    }

    const sid = verifySession(body?.token);
    if (!sid) return res.status(401).json({ error: 'No ticket' });

    const input = parseInput(body);
    const blocked = await checkCall({ ip, sid });
    if (blocked) return res.status(blocked.status).json({ error: blocked.message });

    const out = await describe(input, { apiKey, model: process.env.AI_MODEL || undefined });
    return res.status(200).json({ text: out.text, prompt: out.prompt });
  } catch (err) {
    if (err instanceof InputError) return res.status(400).json({ error: err.message });
    // Never invent a caption: the client shows a labeled failure message.
    console.error('describe failed:', err?.status || '', err?.code || '', err?.message);
    return res.status(502).json({ error: 'The AI could not describe this one.' });
  }
}
