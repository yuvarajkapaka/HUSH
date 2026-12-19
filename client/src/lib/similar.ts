import { trackKey, type Track } from '@hush/shared';
import { api } from '../api/client.ts';
import { ensureResolved } from './resolve.ts';

const KEEP_MS = 30 * 60_000;
const MAX = 40;
const cache = new Map<string, { at: number; songs: Promise<Track[]> }>();

/**
 * Songs like `seed`. Shared by Up Next (which queues them) and the "Similar songs" list, so one song
 * costs one request: on Render the server has to match every suggestion, which takes a few seconds.
 */
export function similarSongs(seed: Track): Promise<Track[]> {
  const key = trackKey(seed);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.songs;
  const songs = ensureResolved(seed).then(api.radio);
  const item = { at: Date.now(), songs };
  cache.delete(key);
  cache.set(key, item);
  if (cache.size > MAX) cache.delete(cache.keys().next().value as string);
  // A failed or empty answer is usually a source hiccup: let the next ask try again.
  const forget = () => {
    if (cache.get(key) === item) cache.delete(key);
  };
  songs.then((s) => !s.length && forget(), forget);
  return songs;
}
