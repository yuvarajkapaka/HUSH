import { Router } from 'express';
import type { LyricLine, Lyrics } from '@hush/shared';
import { HttpError } from '../lib/http.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import { lyricsLimit } from '../lib/limits.ts';

/** Synced lyrics from LRCLIB (free, open lyrics database). */
export const lyricsRouter = Router();

const LRCLIB = 'https://lrclib.net/api';
const UA = 'Hush/0.1 (personal music player)';
const cache = new TtlCache<string, Lyrics>(1000, 24 * 3_600_000);

interface LrcRecord {
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

/** Parses "[mm:ss.xx] line" into timed lines. */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of lrc.split('\n')) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) out.push({ timeMs: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), text });
  }
  return out.sort((a, b) => a.timeMs - b.timeMs);
}

const clean = (s: string) =>
  s
    .replace(/\((feat|ft|with)\.?[^)]*\)/gi, '')
    .replace(/\s-\s.*(remaster|version|edit).*$/i, '')
    .trim();

async function lrc(path: string): Promise<unknown> {
  const res = await fetch(`${LRCLIB}${path}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(502, 'Lyrics service unavailable');
  return res.json();
}

lyricsRouter.get('/lyrics', lyricsLimit, async (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const title = clean(String(q.title ?? '')).slice(0, 200);
  const artist = String(q.artist ?? '').split(',')[0]?.trim().slice(0, 200) ?? '';
  const duration = Number(q.duration) || 0;
  if (!title || !artist) throw new HttpError(400, 'title and artist are required');

  const key = `${title}|${artist}|${duration}`.toLowerCase();
  let lyrics = cache.get(key);
  if (!lyrics) {
    const params = new URLSearchParams({ track_name: title, artist_name: artist });
    if (duration) params.set('duration', String(duration));
    let rec = (await lrc(`/get?${params}`)) as LrcRecord | null;
    if (!rec) {
      // Fuzzy fallback: search, then insist on a close duration so we don't show the wrong song.
      const found = ((await lrc(`/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`)) as LrcRecord[] | null) ?? [];
      rec = found.find((r) => !duration || Math.abs((r.duration ?? 0) - duration) <= 4) ?? null;
    }
    lyrics = {
      synced: rec?.syncedLyrics ? parseLrc(rec.syncedLyrics) : null,
      plain: rec?.plainLyrics ?? null,
      instrumental: rec?.instrumental === true,
    };
    cache.set(key, lyrics);
  }
  res.set('Cache-Control', 'public, max-age=86400').json(lyrics);
});
