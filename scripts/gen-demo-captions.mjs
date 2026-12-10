// Pre-generate the demo captions with the exact same prompt and model as the live site.
// For every demo photo (as a key photo) and every stop question: one call, first
// answer kept, unedited. Writes public/demo/captions.json.
//
//   node --env-file=.env.local scripts/gen-demo-captions.mjs
//
// Needs AI_API_KEY in .env.local. macOS only (uses `sips` to resize like the browser does).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, parseInput } from '../api/_lib/describe-core.js';
import { PROMPTS } from '../shared/prompt.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const demoDir = path.join(root, 'public/demo');
const manifest = JSON.parse(fs.readFileSync(path.join(demoDir, 'manifest.json'), 'utf8'));
const apiKey = process.env.AI_API_KEY;
if (!apiKey) {
  console.error('Set AI_API_KEY in .env.local first.');
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tot-'));
function jpegBase64(file, maxSide) {
  const out = path.join(tmp, `${maxSide}-${path.basename(file)}`);
  if (!fs.existsSync(out)) {
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '80', '-Z', String(maxSide), file, '--out', out], { stdio: 'ignore' });
  }
  return fs.readFileSync(out).toString('base64');
}

// Same formatting the browser uses (en-US, local time).
const longDate = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const clockTime = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const photos = manifest.photos
  .map((p) => ({ ...p, d: new Date(p.date), abs: path.join(demoDir, p.file) }))
  .sort((a, b) => a.d - b.d);

const out = {};
for (const key of photos) {
  const sameDay = photos.filter((p) => dayKey(p.d) === dayKey(key.d));
  const i = sameDay.indexOf(key);
  const mem = [...sameDay.slice(Math.max(0, i - 2), i), key, ...sameDay.slice(i + 1, i + 3)];
  out[key.id] = {};
  for (let q = 0; q < PROMPTS.length; q++) {
    const input = parseInput({
      questionIndex: q,
      date: longDate(key.d),
      time: clockTime(key.d),
      photos: mem.map((p) => ({
        isKey: p === key,
        offsetMin: Math.round((p.d - key.d) / 60000),
        data: jpegBase64(p.abs, p === key ? 768 : 384),
      })),
    });
    try {
      const res = await describe(input, { apiKey, timeoutMs: 30000 });
      out[key.id][q] = { text: res.text, prompt: res.prompt, model: res.model };
      console.log(`${key.id} q${q + 1}: ${res.text}`);
    } catch (err) {
      console.error(`${key.id} q${q + 1}: failed (${err.message}). Left out; the demo will say the AI couldn't describe it.`);
    }
  }
}
fs.writeFileSync(path.join(demoDir, 'captions.json'), JSON.stringify(out, null, 2));
console.log(`Wrote ${Object.keys(out).length} photos × ${PROMPTS.length} questions to public/demo/captions.json`);
