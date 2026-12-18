import { Readable } from 'node:stream';
import { Router, type Request } from 'express';
import type { AudioFormat, SearchType } from '@hush/shared';
import { assertVideoId, HttpError } from '../lib/http.ts';
import { cache } from '../services.ts';
import { resolveSpotifyTrack } from '../sources/matcher.ts';
import { parseCatalogueTrack } from '../lib/validate.ts';
import { extractLimit, searchLimit, streamLimit } from '../lib/limits.ts';
import { warmUp } from '../lib/warmExtractor.ts';
import { catalogue } from '../sources/catalogue.ts';
import { warmJioSaavn } from '../sources/jiosaavn.ts';
import { youtubeUsable } from '../lib/youtubeAccess.ts';

export const musicRouter = Router();

const SEARCH_TYPES: readonly SearchType[] = ['songs', 'artists', 'albums'];

function formatOf(req: Request): AudioFormat {
  return req.query.format === 'm4a' ? 'm4a' : 'opus';
}

musicRouter.get('/search', searchLimit, async (req, res) => {
  // Someone searching will likely press play soon.
  if (youtubeUsable()) warmUp();
  warmJioSaavn();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
  const type = (SEARCH_TYPES as readonly string[]).includes(String(req.query.type))
    ? (req.query.type as SearchType)
    : 'songs';
  if (!q) throw new HttpError(400, 'Missing search query');
  const results = await catalogue.search(q, type);
  res.set('Cache-Control', 'private, max-age=300').json(results);
});

/** Songs to keep playing after `track` when the queue runs out. */
musicRouter.post('/radio', async (req, res) => {
  const seed = parseCatalogueTrack((req.body as { track?: unknown }).track);
  res.json(await catalogue.radio(seed));
});

musicRouter.get('/album/:id', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=3600').json(await catalogue.album(req.params.id));
});

/** Matches a Spotify catalogue track to its YouTube audio (strict duration/artist checks). */
musicRouter.post('/resolve', extractLimit, async (req, res) => {
  const track = parseCatalogueTrack((req.body as { track?: unknown }).track);
  if (track.videoId) {
    res.json(track);
    return;
  }
  const resolved = await resolveSpotifyTrack(track);
  if (!resolved) throw new HttpError(404, 'No matching recording found on YouTube');
  res.json(resolved);
});

musicRouter.get('/stream/:videoId', streamLimit, async (req, res) => {
  const id = assertVideoId(req.params.videoId);
  await cache.serve(req, res, id, formatOf(req));
});

musicRouter.post('/prefetch/:videoId', extractLimit, (req, res) => {
  const id = assertVideoId(req.params.videoId);
  res.status(202).json({ status: cache.prefetch(id, formatOf(req)) });
});

/* Album art proxy: same-origin images let fast-average-color read pixels, and the PWA can cache them. */
const IMAGE_HOSTS = [/\.googleusercontent\.com$/, /^i\d?\.ytimg\.com$/, /\.ggpht\.com$/, /^i\.scdn\.co$/, /^image-cdn-[a-z0-9-]+\.spotifycdn\.com$/, /^mosaic\.scdn\.co$/, /^c\.saavncdn\.com$/];

musicRouter.get('/img', async (req, res) => {
  let url: URL;
  try {
    url = new URL(String(req.query.u ?? ''));
  } catch {
    throw new HttpError(400, 'Bad image url');
  }
  if (url.protocol !== 'https:' || !IMAGE_HOSTS.some((re) => re.test(url.hostname))) {
    throw new HttpError(400, 'Image host not allowed');
  }
  const upstream = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  const type = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !upstream.body || !type.startsWith('image/')) throw new HttpError(502, 'Image unavailable');
  res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=604800, immutable' });
  Readable.fromWeb(upstream.body).pipe(res);
});
