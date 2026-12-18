import { config } from '../config.ts';

/**
 * Whether YouTube will give this server audio right now. Off when YOUTUBE_AUDIO=off (the default on
 * Render), and for a while after YouTube refuses us as a bot: then every attempt would only cost
 * ~30 s before failing the same way, while JioSaavn could have played the song straight away.
 */
const BLOCK_MS = 30 * 60_000;
const BLOCKED_RE = /sign in to confirm|not a bot|failed to extract any player response|automated queries|http error 403|http error 429|too many requests/i;

let blockedUntil = 0;

export function youtubeUsable(): boolean {
  return config.youtubeAudio && Date.now() >= blockedUntil;
}

/** Call with how a YouTube audio attempt went. */
export function noteYoutube(ok: boolean, error?: string): void {
  if (ok) {
    blockedUntil = 0;
  } else if (error && BLOCKED_RE.test(error)) {
    if (Date.now() >= blockedUntil) console.warn(`[audio] YouTube is refusing this server (${error.slice(0, 120)}); JioSaavn only for 30 min`);
    blockedUntil = Date.now() + BLOCK_MS;
  }
}
