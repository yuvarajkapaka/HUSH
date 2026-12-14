import type { Track } from '@hush/shared';
import { rememberTrack } from '../lib/trackInfo.ts';
import { prisma } from '../db.ts';
import { youtube } from './youtube.ts';

/**
 * Finds the YouTube Music recording that matches a Spotify track.
 *
 * Strategy: search by ISRC first (YouTube Music often indexes it), then "title artist".
 * Every candidate is checked strictly: duration within a few seconds, a shared artist,
 * a similar title, and no remix / sped-up / 8D / live / cover variant unless the
 * Spotify title itself says so. Results (including "no match") are cached in the DB.
 */

export const MIN_SCORE = 0.62;

/** Variant words that mean "a different recording". Each is allowed only if Spotify's title has it too. */
const VARIANT_WORDS = [
  'remix', 'rmx', 'sped up', 'speed up', 'slowed', 'reverb', '8d', 'nightcore', 'live', 'cover',
  'karaoke', 'instrumental', 'acoustic', 'extended', 'mashup', 'bass boosted', 'lofi', 'lo-fi',
  'version', 'edit', 'remaster', 'demo', 'reprise', 'piano', 'orchestral', 'tribute', '1 hour', 'loop',
];

export function normalize(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Title without featured-artist and remaster noise, which differ between services. */
function coreTitle(s: string): string {
  return normalize(
    s
      .replace(/\((feat|ft|with)\.?[^)]*\)/gi, ' ')
      .replace(/\[(feat|ft|with)\.?[^\]]*\]/gi, ' ')
      .replace(/\s-\s.*remaster.*$/i, ' ')
      .replace(/\((\d{4} )?remaster(ed)?[^)]*\)/gi, ' '),
  );
}

function tokens(s: string): Set<string> {
  return new Set(s.split(' ').filter((t) => t.length > 0));
}

/** Share of the smaller token set found in the larger one (robust to extra words like "official audio"). */
function overlap(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  return common / Math.min(ta.size, tb.size);
}

function variantMismatch(spTitle: string, ytTitle: string): boolean {
  const sp = ` ${normalize(spTitle)} `;
  const yt = ` ${normalize(ytTitle)} `;
  return VARIANT_WORDS.some((w) => yt.includes(` ${w} `) && !sp.includes(` ${w} `));
}

function artistsOf(s: string): string[] {
  return normalize(s)
    .split(/\s*(?:,| and | x | feat | ft | with )\s*/)
    .map((a) => a.trim())
    .filter(Boolean);
}

export function scoreCandidate(sp: Track, yt: Track): number {
  if (!yt.videoId) return 0;
  // Duration is the strongest signal that it's the same recording.
  const diff = Math.abs(sp.durationSec - yt.durationSec);
  if (sp.durationSec > 0 && yt.durationSec > 0 && diff > 12) return 0;
  if (variantMismatch(sp.title, yt.title)) return 0;

  const durScore = sp.durationSec && yt.durationSec ? (diff <= 2 ? 1 : diff <= 5 ? 0.75 : 0.4) : 0.5;
  const spArtists = artistsOf(sp.artist);
  const ytArtistText = normalize(`${yt.artist} ${yt.title}`);
  const artistScore = spArtists.some((a) => ytArtistText.includes(a)) ? 1 : overlap(normalize(sp.artist), normalize(yt.artist));
  const titleScore = overlap(coreTitle(sp.title), coreTitle(yt.title));
  if (titleScore < 0.5) return 0;

  return titleScore * 0.4 + artistScore * 0.3 + durScore * 0.3;
}

async function bestFor(query: string, sp: Track): Promise<{ track: Track; score: number } | null> {
  const items = await youtube.findRecordings(query).catch(() => null);
  if (!items) return null;
  let best: { track: Track; score: number } | null = null;
  for (const cand of items.slice(0, 10)) {
    const score = scoreCandidate(sp, cand);
    if (score > (best?.score ?? 0)) best = { track: cand, score };
  }
  return best;
}

const inFlight = new Map<string, Promise<Track | null>>();

/** Returns the Spotify track with `videoId` filled in, or null when nothing passes the checks. */
export function resolveSpotifyTrack(sp: Track): Promise<Track | null> {
  const key = sp.spotifyId ?? `${sp.title}|${sp.artist}|${sp.durationSec}`;
  let p = inFlight.get(key);
  if (!p) {
    p = doResolve(sp).finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
}

async function doResolve(sp: Track): Promise<Track | null> {
  if (sp.spotifyId) {
    const cached = await prisma.trackMatch.findUnique({ where: { spotifyId: sp.spotifyId } });
    // Retry old misses after a day: YouTube Music's catalogue changes.
    const fresh = cached && (cached.videoId || Date.now() - cached.createdAt.getTime() < 86_400_000);
    if (cached && fresh) {
      if (!cached.videoId) return null;
      const t = { ...sp, videoId: cached.videoId };
      rememberTrack(t);
      return t;
    }
  }

  const primaryArtist = sp.artist.split(',')[0]?.trim() ?? sp.artist;
  let best = sp.isrc ? await bestFor(sp.isrc, sp) : null;
  if (!best || best.score < 0.85) {
    const byName = await bestFor(`${coreTitle(sp.title)} ${primaryArtist}`, sp);
    if (byName && byName.score > (best?.score ?? 0)) best = byName;
  }
  const ok = best && best.score >= MIN_SCORE ? best : null;

  if (sp.spotifyId) {
    const data = { videoId: ok?.track.videoId ?? null, score: ok?.score ?? best?.score ?? 0, createdAt: new Date() };
    await prisma.trackMatch.upsert({ where: { spotifyId: sp.spotifyId }, create: { spotifyId: sp.spotifyId, ...data }, update: data });
  }
  if (!ok) return null;
  // Keep Spotify's cleaner metadata and artwork; take only the audio source from YouTube.
  const track = { ...sp, videoId: ok.track.videoId, durationSec: sp.durationSec || ok.track.durationSec };
  rememberTrack(track); // Spotify's metadata is the cleanest for the JioSaavn lookup.
  return track;
}
