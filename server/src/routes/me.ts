import { Router } from 'express';
import type { ArtistStat, HistoryPage, Profile, Track } from '@hush/shared';
import { prisma } from '../db.ts';
import { HttpError } from '../lib/http.ts';
import { requireUser, toTrack, userIdOf } from '../lib/users.ts';

/** Your profile (stats, top artists and songs) and your full listening history. */
export const meRouter = Router();
meRouter.use(['/profile', '/history', '/listening'], requireUser);

const PAGE = 50;
/** Stats look at your most recent plays; plenty for a personal app, and keeps the query cheap. */
const STATS_WINDOW = 5000;

/** "Arijit Singh, Shreya Ghoshal & Pritam" → each artist gets the play. */
function artistsOf(artist: string): string[] {
  return artist
    .split(/\s*(?:,|&|\bx\b|\bfeat\.?|\bft\.?)\s*/i)
    .map((a) => a.trim())
    .filter((a) => a.length > 0);
}

meRouter.get('/history', async (req, res) => {
  const userId = userIdOf(res);
  const raw = typeof req.query.before === 'string' ? req.query.before : '';
  const before = raw ? new Date(raw) : null;
  if (before && Number.isNaN(before.getTime())) throw new HttpError(400, 'Bad "before" time');
  const rows = await prisma.history.findMany({
    where: { userId, ...(before ? { playedAt: { lt: before } } : {}) },
    orderBy: { playedAt: 'desc' },
    take: PAGE + 1,
    include: { track: true },
  });
  const page = rows.slice(0, PAGE);
  const body: HistoryPage = {
    items: page.map((h) => ({ id: h.id, playedAt: h.playedAt.toISOString(), track: toTrack(h.track) })),
    nextBefore: rows.length > PAGE ? (page[page.length - 1]?.playedAt.toISOString() ?? null) : null,
  };
  res.json(body);
});

/** Remove one play. Only ever your own. */
meRouter.delete('/history/:id', async (req, res) => {
  const userId = userIdOf(res);
  const id = String(req.params.id ?? '');
  if (!/^[a-z0-9]{10,40}$/i.test(id)) throw new HttpError(400, 'Bad history id');
  await prisma.history.deleteMany({ where: { id, userId } });
  res.status(204).end();
});

/** Clear all of your history. */
meRouter.delete('/history', async (_req, res) => {
  const userId = userIdOf(res);
  await prisma.$transaction([
    prisma.history.deleteMany({ where: { userId } }),
    // Devices keep their running totals, so remember where they stood instead of deleting them.
    prisma.$executeRaw`UPDATE "Listening" SET "cleared" = "seconds" WHERE "userId" = ${userId}`,
  ]);
  res.status(204).end();
});

/** A device's running total of seconds heard. It only ever grows, so late or repeated reports are harmless. */
meRouter.post('/listening', async (req, res) => {
  const userId = userIdOf(res);
  const { device, seconds } = (req.body ?? {}) as { device?: unknown; seconds?: unknown };
  if (typeof device !== 'string' || !/^[0-9a-f-]{36}$/i.test(device)) throw new HttpError(400, 'Bad device id');
  if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 0 || seconds > 1e9) throw new HttpError(400, 'Bad listening time');
  await prisma.$executeRaw`
    INSERT INTO "Listening" ("userId", "deviceId", "seconds") VALUES (${userId}, ${device}, ${seconds})
    ON CONFLICT ("userId", "deviceId") DO UPDATE SET "seconds" = MAX("seconds", excluded."seconds")`;
  res.status(204).end();
});

meRouter.get('/profile', async (_req, res) => {
  const userId = userIdOf(res);
  const [user, liked, playlists, plays, listened, history] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, avatarColor: true, createdAt: true, pinHash: true } }),
    prisma.like.count({ where: { userId } }),
    prisma.playlist.count({ where: { userId } }),
    prisma.history.count({ where: { userId } }),
    prisma.listening.aggregate({ where: { userId }, _sum: { seconds: true, cleared: true } }),
    prisma.history.findMany({ where: { userId }, orderBy: { playedAt: 'desc' }, take: STATS_WINDOW, include: { track: true } }),
  ]);
  if (!user) throw new HttpError(401, 'Unknown user');

  const seconds = (listened._sum.seconds ?? 0) - (listened._sum.cleared ?? 0);
  const tracks = new Map<string, { track: Track; plays: number }>();
  const artists = new Map<string, ArtistStat>();
  for (const h of history) {
    const t = tracks.get(h.videoId);
    if (t) t.plays++;
    else tracks.set(h.videoId, { track: toTrack(h.track), plays: 1 });
    for (const name of artistsOf(h.track.artist)) {
      const key = name.toLowerCase();
      const a = artists.get(key);
      // Newest plays come first, so the first cover seen is the most recent one.
      if (a) a.plays++;
      else artists.set(key, { name, plays: 1, thumbnailUrl: h.track.thumbnailUrl });
    }
  }
  const byPlays = <T extends { plays: number }>(a: T, b: T) => b.plays - a.plays;

  const body: Profile = {
    user: { id: user.id, name: user.name, avatarColor: user.avatarColor, createdAt: user.createdAt.toISOString(), hasPin: !!user.pinHash },
    stats: { plays, minutes: Math.floor(seconds / 60), songs: tracks.size, artists: artists.size, liked, playlists },
    topArtists: [...artists.values()].sort(byPlays).slice(0, 8),
    topTracks: [...tracks.values()].sort(byPlays).slice(0, 5),
  };
  res.json(body);
});
