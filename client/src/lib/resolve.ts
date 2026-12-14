import { isResolved, trackKey, type Track } from '@hush/shared';
import { api } from '../api/client.ts';

const pending = new Map<string, Promise<Track>>();

/**
 * Spotify catalogue results have no audio source until matched to YouTube.
 * Resolves (once per song) and returns a playable Track.
 */
export function ensureResolved(track: Track): Promise<Track> {
  if (isResolved(track)) return Promise.resolve(track);
  const key = trackKey(track);
  let p = pending.get(key);
  if (!p) {
    p = api.resolve(track);
    // Keep successes cached; let failures retry later.
    p.catch(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}
