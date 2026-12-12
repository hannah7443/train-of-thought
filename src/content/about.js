// The info card's words (Figma 77:945 front, 77:954 back). Edit here; the
// layout doesn't need touching. If the text changes in Figma, update it here.
//
// body: paragraphs; each is a list of pieces: a plain string, or
// { i: 'text' } italic, { b: 'text' } bold, { a: 'https://…' } a link (opens in a new tab).

export const ABOUT_PROJECT = {
  title: 'TRAIN OF THOUGHT',
  band: 'ABOUT THIS PROJECT',
  body: [
    ['We live in a fast-paced world: with agentic AI, human productivity has increased exponentially. Almost everything in our lives can be optimized for efficiency.'],
    ['But what truly belongs to us? Is the purpose of life to always optimize? And most importantly, why do we ', { i: 'still' }, ' always feel like we are running out of time?'],
    [
      "Train of Thought is a platform that explores the tradeoff between personal memories, human efficiency, and ownership. Ride the local and you write every memory yourself, with no clock. Ride the express and you get fifteen seconds and a button that will write it for you. On the local train, you can spend as much time as you want reflecting on your memories, but you may lose time. On the express train, you can easily have the AI-generated summary written for you to maximize your efficiency if you're running low on time, but you may lose ownership of your own memory.",
    ],
    ['It’s up to you to decide what’s most important to you. Follow your train of thought to decide.'],
  ],
  // Not in the Figma frame: the privacy note (SPEC-info-ending-archive.md), set small above the text.
  privacy: "Train of Thought doesn't store your photos anywhere. If you choose to keep a journey, it's saved only in your own browser.",
};

export const ABOUT_ARTIST = {
  name: 'HANNAH SHIN',
  band: 'ABOUT THE ARTIST',
  body: [
    [
      'This project was created by ',
      { b: 'Hannah Shin, ' },
      'a student at ',
      { b: 'Duke University ' },
      'studying Computational Media - a combined degree in Computer Science and Visual Media. This was a final project for CMAC 240S: Multimedia Web-based Communications, The Internet of Care.',
    ],
    ['View more of her work and connect with her here: ', { a: 'https://hannahshin.space/' }],
  ],
  links: [{ label: 'Portfolio', href: 'https://hannahshin.space/' }],
};
