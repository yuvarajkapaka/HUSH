import { CacheManager } from './cache/cacheManager.ts';
import { config } from './config.ts';
import { audio } from './sources/audio.ts';

/** Audio: JioSaavn first, YouTube as the fallback (sources/audio.ts). */
export const source = audio;
export const cache = new CacheManager(source, config.cacheDir, config.cacheMaxBytes);

/** The catalogue (search, albums, radio) is Spotify only: see sources/spotify.ts. */
