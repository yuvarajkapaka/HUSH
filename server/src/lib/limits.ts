import { rateLimit, type Options } from 'express-rate-limit';
import { ipKey } from './clientIp.ts';

export const limitBase: Partial<Options> = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKey(req),
  // We compute the client IP ourselves (see clientIp.ts), so skip the trust-proxy checks.
  validate: { trustProxy: false, xForwardedForHeader: false },
  handler: (_req, res) => {
    res.status(429).json({ error: 'Slow down a little — try again in a moment.' });
  },
};

const MIN = 60_000;

/** Search is typed with a debounce; this is generous for a few friends sharing one connection. */
export const searchLimit = rateLimit({ ...limitBase, windowMs: MIN, limit: 60 });

/** Audio: every seek is a new Range request, so allow plenty — this only stops scraping. */
export const streamLimit = rateLimit({ ...limitBase, windowMs: MIN, limit: 300 });

/** Cold yt-dlp extractions are the expensive part. */
export const extractLimit = rateLimit({ ...limitBase, windowMs: MIN, limit: 40 });

export const lyricsLimit = rateLimit({ ...limitBase, windowMs: MIN, limit: 60 });
