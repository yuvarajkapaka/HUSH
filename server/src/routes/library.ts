import { Router } from 'express';
import { sameTrack, type HomeFeed, type PlaylistDetail, type PlaylistSummary, type Track } from '@hush/shared';
import { prisma } from '../db.ts';
import { assertVideoId, HttpError } from '../lib/http.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import { requireUser, toTrack, upsertTrack, userIdOf } from '../lib/users.ts';
import { parseName, parseTrack } from '../lib/validate.ts';
import { catalogue } from '../sources/catalogue.ts';

export const libraryRouter = Router();

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

// POST /users (create/refresh an account) lives in routes/account.ts with the PIN login.

/* Everything below belongs to a user. Scoped by path so other /api routes stay public. */
const mine = Router();
mine.use(['/home', '/history', '/likes', '/playlists'], requireUser);
libraryRouter.use(mine);

/* ------------------------------------------------------------------ */
/* Home & history                                                      */
/* ------------------------------------------------------------------ */

const quickPickCache = new TtlCache<string, Track[]>(500, 10 * 60_000);
/** The last picks that worked for each person, shown when the music source is having a bad moment. */
const lastGoodPicks = new TtlCache<string, Track[]>(500, 24 * 60 * 60_000);

async function recentlyPlayedBy(userId: string): Promise<Track[]> {
  const history = await prisma.history.findMany({
    where: { userId },
    orderBy: { playedAt: 'desc' },
    take: 80,
    include: { track: true },
  });
  const seen = new Set<string>();
  const recentlyPlayed: Track[] = [];
  for (const h of history) {
    if (seen.has(h.videoId)) continue;
    seen.add(h.videoId);
    recentlyPlayed.push(toTrack(h.track));
    if (recentlyPlayed.length >= 12) break;
  }
  return recentlyPlayed;
}

const pickKey = (userId: string, recentlyPlayed: Track[]) => `${userId}:${recentlyPlayed[0]?.videoId ?? 'none'}`;

/**
 * The home feed answers from the database alone, so it's instant; quick picks (a slow catalogue call)
 * come from GET /home/picks, which the app asks for alongside. Cached picks are included here when we have them.
 */
mine.get('/home', async (_req, res) => {
  const userId = userIdOf(res);
  const recentlyPlayed = await recentlyPlayedBy(userId);
  const feed: HomeFeed = { recentlyPlayed, quickPicks: quickPickCache.get(pickKey(userId, recentlyPlayed)) ?? [] };
  res.json(feed);
});

mine.get('/home/picks', async (_req, res) => {
  const userId = userIdOf(res);
  const recentlyPlayed = await recentlyPlayedBy(userId);
  const key = pickKey(userId, recentlyPlayed);
  let quickPicks = quickPickCache.get(key) ?? [];
  if (!quickPicks.length) {
    try {
      const seed = recentlyPlayed[0];
      const picks = seed ? await catalogue.radio(seed) : await catalogue.discover();
      quickPicks = picks.filter((t) => !recentlyPlayed.some((r) => sameTrack(r, t))).slice(0, 12);
    } catch {
      /* fall back below */
    }
    // Only remember real answers: an empty one is usually a source hiccup, so the next visit tries again.
    if (quickPicks.length) {
      quickPickCache.set(key, quickPicks);
      lastGoodPicks.set(userId, quickPicks);
    } else {
      quickPicks = lastGoodPicks.get(userId) ?? [];
    }
  }
  res.json(quickPicks);
});

mine.post('/history', async (req, res) => {
  const userId = userIdOf(res);
  const track = parseTrack((req.body as { track?: unknown }).track);
  await upsertTrack(track);
  // Ignore rapid repeats of the same song (restarts, StrictMode double effects).
  const last = await prisma.history.findFirst({ where: { userId }, orderBy: { playedAt: 'desc' } });
  if (!last || last.videoId !== track.videoId || Date.now() - last.playedAt.getTime() > 30_000) {
    await prisma.history.create({ data: { userId, videoId: track.videoId } });
  }
  res.status(204).end();
});

/* ------------------------------------------------------------------ */
/* Likes                                                               */
/* ------------------------------------------------------------------ */

mine.get('/likes', async (_req, res) => {
  const likes = await prisma.like.findMany({
    where: { userId: userIdOf(res) },
    orderBy: { createdAt: 'desc' },
    include: { track: true },
  });
  res.json(likes.map((l) => toTrack(l.track)));
});

mine.post('/likes/:videoId', async (req, res) => {
  const userId = userIdOf(res);
  const videoId = assertVideoId(req.params.videoId);
  const body = req.body as { track?: unknown } | undefined;
  if (!body?.track) throw new HttpError(400, 'Missing track');
  const track = parseTrack(body.track);
  if (track.videoId !== videoId) throw new HttpError(400, 'Track does not match');
  await upsertTrack(track);
  await prisma.like.upsert({
    where: { userId_videoId: { userId, videoId } },
    create: { userId, videoId },
    update: {},
  });
  res.status(204).end();
});

mine.delete('/likes/:videoId', async (req, res) => {
  const videoId = assertVideoId(req.params.videoId);
  await prisma.like.deleteMany({ where: { userId: userIdOf(res), videoId } });
  res.status(204).end();
});

/* ------------------------------------------------------------------ */
/* Playlists                                                           */
/* ------------------------------------------------------------------ */

async function ownedPlaylist(id: string, userId: string) {
  const pl = await prisma.playlist.findUnique({ where: { id } });
  if (!pl || pl.userId !== userId) throw new HttpError(404, 'Playlist not found');
  return pl;
}

async function playlistDetail(id: string): Promise<PlaylistDetail> {
  const pl = await prisma.playlist.findUniqueOrThrow({
    where: { id },
    include: { tracks: { orderBy: { position: 'asc' }, include: { track: true } } },
  });
  const tracks = pl.tracks.map((pt) => toTrack(pt.track));
  return {
    id: pl.id,
    name: pl.name,
    trackCount: tracks.length,
    coverUrls: tracks.slice(0, 4).map((t) => t.thumbnailUrl),
    updatedAt: pl.updatedAt.toISOString(),
    tracks,
  };
}

mine.get('/playlists', async (_req, res) => {
  const lists = await prisma.playlist.findMany({
    where: { userId: userIdOf(res) },
    orderBy: { updatedAt: 'desc' },
    include: {
      tracks: { orderBy: { position: 'asc' }, take: 4, include: { track: { select: { thumbnailUrl: true } } } },
      _count: { select: { tracks: true } },
    },
  });
  const out: PlaylistSummary[] = lists.map((pl) => ({
    id: pl.id,
    name: pl.name,
    trackCount: pl._count.tracks,
    coverUrls: pl.tracks.map((t) => t.track.thumbnailUrl),
    updatedAt: pl.updatedAt.toISOString(),
  }));
  res.json(out);
});

mine.post('/playlists', async (req, res) => {
  const userId = userIdOf(res);
  const body = (req.body ?? {}) as { name?: unknown; tracks?: unknown };
  const name = parseName(body.name);
  const tracks = Array.isArray(body.tracks) ? body.tracks.slice(0, 500).map(parseTrack) : [];
  for (const t of tracks) await upsertTrack(t);
  const pl = await prisma.playlist.create({
    data: { name, userId, tracks: { create: tracks.map((t, position) => ({ videoId: t.videoId, position })) } },
  });
  res.status(201).json(await playlistDetail(pl.id));
});

mine.get('/playlists/:id', async (req, res) => {
  await ownedPlaylist(req.params.id, userIdOf(res));
  res.json(await playlistDetail(req.params.id));
});

mine.patch('/playlists/:id', async (req, res) => {
  await ownedPlaylist(req.params.id, userIdOf(res));
  const name = parseName((req.body as { name?: unknown }).name);
  await prisma.playlist.update({ where: { id: req.params.id }, data: { name } });
  res.json(await playlistDetail(req.params.id));
});

mine.delete('/playlists/:id', async (req, res) => {
  await ownedPlaylist(req.params.id, userIdOf(res));
  await prisma.playlist.delete({ where: { id: req.params.id } });
  res.status(204).end();
});

mine.post('/playlists/:id/tracks', async (req, res) => {
  const id = req.params.id;
  await ownedPlaylist(id, userIdOf(res));
  const track = parseTrack((req.body as { track?: unknown }).track);
  await upsertTrack(track);
  const last = await prisma.playlistTrack.findFirst({ where: { playlistId: id }, orderBy: { position: 'desc' } });
  await prisma.playlistTrack.create({ data: { playlistId: id, videoId: track.videoId, position: (last?.position ?? -1) + 1 } });
  await prisma.playlist.update({ where: { id }, data: { updatedAt: new Date() } });
  res.status(201).json(await playlistDetail(id));
});

/** Replaces the order (and membership) of a playlist with a list of videoIds already in it. */
mine.put('/playlists/:id/tracks', async (req, res) => {
  const id = req.params.id;
  await ownedPlaylist(id, userIdOf(res));
  const ids = (req.body as { videoIds?: unknown }).videoIds;
  if (!Array.isArray(ids) || ids.length > 2000) throw new HttpError(400, 'videoIds must be an array');
  const videoIds = ids.map(assertVideoId);
  const existing = new Set(
    (await prisma.playlistTrack.findMany({ where: { playlistId: id }, select: { videoId: true } })).map((p) => p.videoId),
  );
  if (videoIds.some((v) => !existing.has(v))) throw new HttpError(400, 'Unknown track in playlist order');
  await prisma.$transaction([
    prisma.playlistTrack.deleteMany({ where: { playlistId: id } }),
    ...videoIds.map((videoId, position) => prisma.playlistTrack.create({ data: { playlistId: id, videoId, position } })),
    prisma.playlist.update({ where: { id }, data: { updatedAt: new Date() } }),
  ]);
  res.json(await playlistDetail(id));
});
