import type { Request, Response, NextFunction } from 'express';
import type { Track } from '@hush/shared';
import { prisma } from '../db.ts';
import { HttpError } from './http.ts';
import { parseUserId } from './validate.ts';

/** Resolves `x-user-id` to an existing user and stores it in res.locals.userId. */
export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = parseUserId(req.header('x-user-id'));
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!user) throw new HttpError(401, 'Unknown user');
  res.locals.userId = id;
  next();
}

export function userIdOf(res: Response): string {
  const id: unknown = res.locals.userId;
  if (typeof id !== 'string') throw new HttpError(401, 'Missing user');
  return id;
}

export async function upsertTrack(t: Track): Promise<void> {
  const data = {
    title: t.title,
    artist: t.artist,
    album: t.album,
    thumbnailUrl: t.thumbnailUrl,
    durationSec: t.durationSec,
    spotifyId: t.spotifyId ?? null,
    isrc: t.isrc ?? null,
  };
  await prisma.track.upsert({ where: { videoId: t.videoId }, create: { videoId: t.videoId, ...data }, update: data });
}

type TrackRow = {
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  thumbnailUrl: string;
  durationSec: number;
  spotifyId?: string | null;
  isrc?: string | null;
};

export function toTrack(r: TrackRow): Track {
  return {
    videoId: r.videoId,
    title: r.title,
    artist: r.artist,
    album: r.album,
    thumbnailUrl: r.thumbnailUrl,
    durationSec: r.durationSec,
    spotifyId: r.spotifyId ?? null,
    isrc: r.isrc ?? null,
  };
}
