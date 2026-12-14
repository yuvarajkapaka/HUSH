import { Readable } from 'node:stream';
import { Router, type Request } from 'express';
import { SPOTIFY_ID_RE, type AudioFormat, type SearchType } from '@hush/shared';
import { assertVideoId, HttpError } from '../lib/http.ts';
import { cache, catalogue, source } from '../services.ts';
import { resolveSpotifyTrack } from '../sources/matcher.ts';
import { spotify } from '../sources/spotify.ts';
import { parseCatalogueTrack } from '../lib/validate.ts';
import { extractLimit, searchLimit, streamLimit } from '../lib/limits.ts';

export const musicRouter = Router();

const SEARCH_TYPES: readonly SearchType[] = ['songs', 'artists', 'albums'];
const BROWSE_ID_RE = /^[A-Za-z0-9_-]{5,64}$/;

function formatOf(req: Request): AudioFormat {
  return req.query.format === 'm4a' ? 'm4a' : 'opus';
}

musicRouter.get('/search', searchLimit, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
  const type = (SEARCH_TYPES as readonly string[]).includes(String(req.query.type))
    ? (req.query.type as SearchType)
    : 'songs';
  if (!q) throw new HttpError(400, 'Missing search query');
  const primary = catalogue();
  let results;
  try {
    results = await primary.search(q, type);
  } catch (e) {
    if (primary === source) throw e;
    // Spotify down, rate-limited or misconfigured: YouTube Music still has the song.
    console.warn(`[search] Spotify failed (${e instanceof Error ? e.message : e}); using YouTube Music`);
    results = await source.search(q, type);
  }
  res.set('Cache-Control', 'private, max-age=300').json(results);
});

musicRouter.get('/track/:videoId', async (req, res) => {
  const id = assertVideoId(req.params.videoId);
  res.set('Cache-Control', 'private, max-age=3600').json(await source.getTrack(id));
});

musicRouter.get('/up-next/:videoId', async (req, res) => {
  const id = assertVideoId(req.params.videoId);
  res.set('Cache-Control', 'private, max-age=600').json(await source.getUpNext(id));
});

musicRouter.get('/album/:browseId', async (req, res) => {
  const id = req.params.browseId;
  const album = SPOTIFY_ID_RE.test(id) ? spotify.getAlbum(id) : BROWSE_ID_RE.test(id) ? source.getAlbum(id) : null;
  if (!album) throw new HttpError(400, 'Invalid album id');
  res.set('Cache-Control', 'private, max-age=3600').json(await album);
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
const IMAGE_HOSTS = [/\.googleusercontent\.com$/, /^i\d?\.ytimg\.com$/, /\.ggpht\.com$/, /^i\.scdn\.co$/, /^image-cdn-[a-z0-9-]+\.spotifycdn\.com$/, /^mosaic\.scdn\.co$/];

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
