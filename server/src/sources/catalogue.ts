import { SPOTIFY_ID_RE, type AlbumResult, type SearchType, type Track } from '@hush/shared';
import { HttpError } from '../lib/http.ts';
import { youtubeUsable } from '../lib/youtubeAccess.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import { saavnSuggestions } from './jiosaavn.ts';
import { resolveSpotifyTrack } from './matcher.ts';
import type { SearchResults } from './SourceAdapter.ts';
import { spotify, spotifyConfigured, SpotifyError } from './spotify.ts';
import { youtubeCatalogue } from './youtube.ts';

/**
 * The catalogue: Spotify whenever it works, YouTube Music while it doesn't (no keys yet,
 * Premium not active, outage). After a Spotify failure we stay on YouTube Music for a few
 * minutes, then try Spotify again — so Hush moves over by itself once Spotify starts working.
 */
const RETRY_MS = 10 * 60_000;
let pausedUntil = 0;
let lastError: string | null = null;

export function spotifyActive(): boolean {
  return spotifyConfigured() && Date.now() >= pausedUntil;
}

/** Why Spotify isn't being used right now, if it's configured but failing. */
export function spotifyProblem(): string | null {
  return spotifyConfigured() && !spotifyActive() ? lastError : null;
}

/** Marks Spotify healthy/unhealthy from outside (the health check). */
export function noteSpotify(ok: boolean, error: string | null): void {
  if (ok) {
    pausedUntil = 0;
    lastError = null;
  } else if (spotifyConfigured()) {
    pause(error ?? 'Spotify unavailable');
  }
}

function pause(message: string): void {
  if (Date.now() >= pausedUntil) console.warn(`[catalogue] Spotify unavailable (${message}); using YouTube Music for now`);
  pausedUntil = Date.now() + RETRY_MS;
  lastError = message;
}

async function preferSpotify<T>(fromSpotify: () => Promise<T>, fromYouTube: () => Promise<T>): Promise<T> {
  if (spotifyActive()) {
    try {
      return await fromSpotify();
    } catch (e) {
      // A bad request is about this query, not Spotify as a whole: don't switch over for it.
      const systemic = !(e instanceof SpotifyError) || e.status === 401 || e.status === 403 || e.status === 429 || e.status >= 500;
      if (systemic) pause(e instanceof Error ? e.message : String(e));
    }
  }
  return fromYouTube();
}

const saavnRadioCache = new TtlCache<string, Track[]>(300, 30 * 60_000);

/**
 * Up Next from JioSaavn's suggestions, each matched to a playable recording with the normal search.
 * For servers YouTube blocks (Render), where YouTube Music's own "up next" fails with 403.
 */
async function saavnRadio(seed: Track): Promise<Track[]> {
  const key = `${seed.title}|${seed.artist}|${seed.durationSec}`;
  const hit = saavnRadioCache.get(key);
  if (hit) return hit;
  const picks = await saavnSuggestions({ title: seed.title, artist: seed.artist, durationSec: seed.durationSec });
  const out: (Track | null)[] = new Array(picks.length).fill(null);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < picks.length) {
      const i = next++;
      out[i] = await resolveSpotifyTrack(picks[i]!).catch(() => null);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const seen = new Set([seed.videoId]);
  const tracks = out.filter((t): t is Track => !!t && !seen.has(t.videoId) && !!seen.add(t.videoId));
  if (tracks.length) saavnRadioCache.set(key, tracks);
  return tracks;
}

/** Last-resort Up Next: the artist's songs from the normal search, minus the seed. */
async function artistRadio(seed: Track): Promise<Track[]> {
  const artist = seed.artist.split(',')[0]?.trim();
  if (!artist) return [];
  const res = await catalogue.search(artist, 'songs');
  if (res.type !== 'songs') return [];
  const title = seed.title.toLowerCase();
  return res.items.filter((t) => t.videoId !== seed.videoId && t.title.toLowerCase() !== title).slice(0, 20);
}

export const catalogue = {
  search(q: string, type: SearchType): Promise<SearchResults> {
    return preferSpotify(
      () => spotify.search(q, type),
      () => youtubeCatalogue.search(q, type),
    );
  },

  async radio(seed: Track): Promise<Track[]> {
    const tracks = await preferSpotify(
      () => spotify.radio(seed),
      async () => {
        // YouTube Music's "up next" is refused wherever YouTube blocks the server (Render).
        if (youtubeUsable()) {
          try {
            const tracks = await youtubeCatalogue.radio(seed);
            if (tracks.length) return tracks;
          } catch (e) {
            console.warn(`[radio] YouTube Music up next failed (${e instanceof Error ? e.message.slice(0, 120) : e}); using JioSaavn suggestions`);
          }
        }
        return saavnRadio(seed).catch((e: unknown) => {
          console.warn(`[radio] JioSaavn suggestions failed (${e instanceof Error ? e.message.slice(0, 120) : e})`);
          return [];
        });
      },
    ).catch(() => [] as Track[]);
    if (tracks.length) return tracks;
    // No suggestions at all (seed not on JioSaavn, a relay down): keep the music going with more by the same artist.
    return artistRadio(seed).catch(() => []);
  },

  discover(): Promise<Track[]> {
    return preferSpotify(
      () => spotify.discover(),
      () => youtubeCatalogue.discover(),
    );
  },

  /** Album ids say where they came from: 22-char Spotify ids, otherwise YouTube Music browse ids. */
  async album(id: string): Promise<{ album: AlbumResult; tracks: Track[] }> {
    if (SPOTIFY_ID_RE.test(id)) {
      if (!spotifyConfigured()) throw new HttpError(404, 'Album not found');
      try {
        return await spotify.getAlbum(id);
      } catch (e) {
        if (e instanceof SpotifyError && e.status === 404) throw new HttpError(404, 'Album not found');
        throw new HttpError(503, 'Spotify is unavailable right now, so this album can’t be opened.', 'spotify_error');
      }
    }
    if (!/^[A-Za-z0-9_-]{5,64}$/.test(id)) throw new HttpError(400, 'Invalid album id');
    return youtubeCatalogue.getAlbum(id);
  },
};
