// The public address printed on saved map images. Set VITE_SITE_URL in Vercel
// (e.g. train-of-thought.vercel.app); otherwise the current host is used.
export const SITE_URL = (import.meta.env.VITE_SITE_URL || location.host).replace(/^https?:\/\//, '').replace(/\/$/, '');
