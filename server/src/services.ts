import { CacheManager } from './cache/cacheManager.ts';
import { config } from './config.ts';
import { youtube } from './sources/youtube.ts';

export const source = youtube;
export const cache = new CacheManager(source, config.cacheDir, config.cacheMaxBytes);

import { spotify, spotifyConfigured } from './sources/spotify.ts';

/** Search results come from Spotify when keys are configured, else YouTube Music. */
export function catalogue() {
  return spotifyConfigured() ? spotify : source;
}
