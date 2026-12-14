import { CacheManager } from './cache/cacheManager.ts';
import { config } from './config.ts';
import { youtube } from './sources/youtube.ts';

export const source = youtube;
export const cache = new CacheManager(source, config.cacheDir, config.cacheMaxBytes);
