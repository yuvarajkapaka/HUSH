import { Readable } from 'node:stream';
import { Router, type Request } from 'express';
import type { AudioFormat, SearchType } from '@hush/shared';
import { assertVideoId, HttpError } from '../lib/http.ts';
import { cache, source } from '../services.ts';

export const musicRouter = Router();

const SEARCH_TYPES: readonly SearchType[] = ['songs', 'artists', 'albums'];
const BROWSE_ID_RE = /^[A-Za-z0-9_-]{5,64}$/;

function formatOf(req: Request): AudioFormat {
  return req.query.format === 'm4a' ? 'm4a' : 'opus';
}

musicRouter.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
  const type = (SEARCH_TYPES as readonly string[]).includes(String(req.query.type))
    ? (req.query.type as SearchType)
    : 'songs';
  if (!q) throw new HttpError(400, 'Missing search query');
  res.set('Cache-Control', 'private, max-age=300').json(await source.search(q, type));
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
  if (!BROWSE_ID_RE.test(id)) throw new HttpError(400, 'Invalid album id');
  res.set('Cache-Control', 'private, max-age=3600').json(await source.getAlbum(id));
});

musicRouter.get('/stream/:videoId', async (req, res) => {
  const id = assertVideoId(req.params.videoId);
  await cache.serve(req, res, id, formatOf(req));
});

musicRouter.post('/prefetch/:videoId', (req, res) => {
  const id = assertVideoId(req.params.videoId);
  res.status(202).json({ status: cache.prefetch(id, formatOf(req)) });
});

/* Album art proxy: same-origin images let fast-average-color read pixels, and the PWA can cache them. */
const IMAGE_HOSTS = [/\.googleusercontent\.com$/, /^i\d?\.ytimg\.com$/, /\.ggpht\.com$/];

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
