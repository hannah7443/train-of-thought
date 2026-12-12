# Train of Thought

An interactive web piece for **CMAC 240S, The Internet of Care**, by **Hannah Shin**.

**Live:** https://trainofthought.hannahshin.space/

## Artist statement
>
We live in a fast-paced world: with agentic AI, human productivity has increased exponentially. Almost everything in our lives can be optimized for efficiency.

But what truly belongs to us? Is the purpose of life to always optimize? And most importantly, why do we still always feel like we are running out of time?

Train of Thought is a platform that explores the tradeoff between personal memories, human efficiency, and ownership. Ride the **local** and you write every memory yourself, with no clock. Ride the **express** and you get fifteen seconds and a button that will write it for you. On the local train, you can spend as much time as you want reflecting on your memories, but you may lose time. On the express train, you can easily have the AI-generated summary written for you to maximize your efficiency if you're running low on time, but you may lose ownership of your own memory.

It’s up to you to decide what’s most important to you. Follow your train of thought to decide.
>
> 

## What is sent to the AI

- Only the photos in your **5 memories**: each stop's key photo (about 768 px) and up to 4 photos taken just before and after it that day (about 384 px), plus the date, the time, and that stop's question.
- Nothing else leaves your device. Photos are never stored, on the server or in your browser.
- The AI gets the same task and the same photos you do. Its prompt is shown in full behind **See the prompt**, and its first answer is shown unedited.
- Model: `claude-haiku-5-5` (Anthropic), set in `shared/prompt.js`.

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
