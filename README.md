# Train of Thought

An interactive web piece for **CMAC 240S, The Internet of Care**, by **Hannah Shin**.

**Live:** _add the Vercel URL here after deploying_

## Artist statement

> _Draft from the project brief. Rewrite in your own voice before submitting._
>
> Upload every photo from the last 30 days and the month becomes a subway map, one station per day. The train stops at five of them. At each stop you're asked a question about the photo, and an AI is asked the very same question, about the very same photos. Then you choose which version to keep, and the one you keep becomes that station's caption.
>
> Ride the **local** and you write every memory yourself, with no clock. Ride the **express** and you get thirty seconds and a button that will write it for you. The question underneath both: what's left over after something is summarized, and is that leftover part the point?

## What is sent to the AI

- Only the photos in your **5 memories**: each stop's key photo (about 768 px) and up to 4 photos taken just before and after it that day (about 384 px), plus the date, the time, and that stop's question.
- Nothing else leaves your device. Photos are never stored, on the server or in your browser.
- The AI gets the same task and the same photos you do. Its prompt is shown in full behind **See the prompt**, and its first answer is shown unedited.
- Model: `claude-haiku-5-5` (Anthropic), set in `shared/prompt.js`.

## Run locally

```bash
npm install
cp .env.example .env.local   # then put your Anthropic key in AI_API_KEY
npm run dev                  # http://localhost:5173, /api/describe included
```

**Ride with sample photos** works with no key and no network.

## Deploy (Vercel)

1. Import the GitHub repo in Vercel (framework: Vite, detected automatically).
2. In Settings → Environment Variables, set `AI_API_KEY` (plus `SESSION_SECRET` and `DAILY_CALL_LIMIT` if you like). Optional: `AI_MODEL=claude-sonnet-5-5` for the critique.
3. Recommended for the public link: add **Upstash Redis** from the Vercel Marketplace so the rate limits are shared across instances. Without it, the limits are per instance (best effort).
4. **Set a monthly spend limit in the Anthropic console.** That is the hard cap.

Cost guards in `api/_lib/limits.js`: 5 AI calls per ride (signed ticket), about 30 requests per minute per IP (a class on one Wi-Fi shares an IP), and a daily cap (`DAILY_CALL_LIMIT`). When the daily cap is reached, the site offers the sample ride instead.

## Sample photos (demo mode)

`public/demo/` holds the sample ride: 17 photos from the Figma upload frames with all metadata stripped, `manifest.json`, and `captions.json` (pre-generated AI captions). **The sample dates are made up** so the photos fit one month (Nov 9 – Dec 8, 2026, with its own fixed "today"). The map, the ride and the prompt sent to the AI all use those same made-up dates. The opener's photos are in `public/media/cover/` (from the "random photo chooser" frame).

To make the captions, run once with your key in `.env.local`:

```bash
npm run demo-captions
```

This uses the same prompt, model and pipeline as the live site, one call per photo per question, first answer kept. Until it's run, the sample ride says "The AI couldn't describe this one." To use your own photos, strip their metadata (location!), drop them in `public/demo/`, list them in `manifest.json`, and re-run the script.

## Structure

```
index.html
src/main.js            state + screen router, fixed 1280×832 stage
src/screens/           upload, map (empty / line card / populated), picker, ride (local + express), chooser
src/lib/photos.js      EXIF dates, screenshot filter, thumbnails, burst dedupe, memories, picking 5
src/lib/ai.js          client for /api/describe, in-memory cache, demo captions
src/lib/map-data.js    lines, stations and labels from the Figma map
shared/prompt.js       the 5 questions, the model, the exact prompt (shared by client, server, script)
api/describe.js        Vercel function (key stays server-side)
public/media/figma/    assets exported from Figma
```

Design: Figma file `EObl7DzrcDahb7WGLSP0mp`, page "final".
