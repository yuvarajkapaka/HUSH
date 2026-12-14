import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { ImportJob, Track } from '@hush/shared';
import { prisma } from '../db.ts';
import { HttpError } from '../lib/http.ts';
import { requireUser, upsertTrack, userIdOf } from '../lib/users.ts';
import { resolveSpotifyTrack } from '../sources/matcher.ts';
import { spotify, trackArtwork } from '../sources/spotify.ts';

export const importsRouter = Router();
importsRouter.use(['/imports', '/playlists/import'], requireUser);

const MAX_TRACKS = 500;
const CONCURRENCY = 4;
const jobs = new Map<string, ImportJob & { userId: string }>();

/** Accepts open.spotify.com/playlist/<id>, spotify:playlist:<id>, or a bare id. */
export function parsePlaylistId(input: string): string | null {
  const m = /(?:playlist[/:])([A-Za-z0-9]{22})/.exec(input) ?? /^([A-Za-z0-9]{22})$/.exec(input.trim());
  return m?.[1] ?? null;
}

importsRouter.post('/playlists/import', async (req, res) => {
  const userId = userIdOf(res);
  const id = parsePlaylistId(String((req.body as { url?: unknown }).url ?? ''));
  if (!id) throw new HttpError(400, 'Paste a Spotify playlist link');
  const running = [...jobs.values()].filter((j) => j.userId === userId && j.status === 'running');
  if (running.length) throw new HttpError(429, 'An import is already running');

  // Works without Spotify keys or Premium: falls back to the public playlist page.
  const source = await spotify.getPlaylist(id).catch((e: unknown) => {
    throw new HttpError(404, e instanceof Error && /private|not found/i.test(e.message) ? "Can't open that playlist. Is it public?" : "Couldn't read that playlist from Spotify. Try again in a moment.");
  });
  if (!source.tracks.length) throw new HttpError(404, "That playlist is empty, or it's private.");
  const tracks = source.tracks.slice(0, MAX_TRACKS);
  const job: ImportJob & { userId: string } = {
    id: randomUUID(),
    userId,
    status: 'running',
    name: source.name.slice(0, 60) || 'Imported playlist',
    total: tracks.length,
    processed: 0,
    matched: 0,
    playlistId: null,
    error: null,
  };
  jobs.set(job.id, job);
  void runImport(job, tracks, source.sharedCover);
  res.status(202).json(publicJob(job));
});

importsRouter.get('/imports/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || job.userId !== userIdOf(res)) throw new HttpError(404, 'Import not found');
  res.set('Cache-Control', 'no-store').json(publicJob(job));
});

function publicJob(j: ImportJob & { userId: string }): ImportJob {
  const { userId: _omit, ...rest } = j;
  return rest;
}

async function runImport(job: ImportJob & { userId: string }, tracks: Track[], sharedCover = false): Promise<void> {
  const resolved: (Track | null)[] = new Array(tracks.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < tracks.length) {
      const i = next++;
      try {
        let t = tracks[i] as Track;
        // From the embed page every song has the playlist's cover; fetch each song's own.
        if (sharedCover && t.spotifyId) t = { ...t, thumbnailUrl: (await trackArtwork(t.spotifyId)) ?? t.thumbnailUrl };
        resolved[i] = await resolveSpotifyTrack(t);
      } catch {
        resolved[i] = null;
      }
      job.processed++;
      if (resolved[i]) job.matched++;
    }
  };
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    const ok = resolved.filter((t): t is Track => t !== null);
    for (const t of ok) await upsertTrack(t);
    const pl = await prisma.playlist.create({
      data: {
        name: job.name,
        userId: job.userId,
        tracks: { create: ok.map((t, position) => ({ videoId: t.videoId, position })) },
      },
    });
    job.playlistId = pl.id;
    job.status = 'done';
    console.log(`[import] "${job.name}": matched ${job.matched}/${job.total}`);
  } catch (e) {
    job.status = 'error';
    job.error = e instanceof Error ? e.message : 'Import failed';
  }
  // Forget finished jobs after an hour.
  setTimeout(() => jobs.delete(job.id), 3_600_000).unref();
}
