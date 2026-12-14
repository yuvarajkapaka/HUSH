import { CacheManager } from './cache/cacheManager.ts';
import { config } from './config.ts';
import { youtube } from './sources/youtube.ts';

/** YouTube is the audio source only. */
export const source = youtube;
export const cache = new CacheManager(source, config.cacheDir, config.cacheMaxBytes);

/** The catalogue (search, albums, radio) is Spotify only: see sources/spotify.ts. */
