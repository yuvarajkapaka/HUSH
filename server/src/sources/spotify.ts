import type { AlbumResult, ArtistResult, Track } from '@hush/shared';
import { config } from '../config.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import type { SearchResults } from './SourceAdapter.ts';

/**
 * Spotify Web API, used for the catalogue only (search, artwork, albums, playlists).
 * Spotify never provides audio here; songs are matched to YouTube for playback.
 * Auth is the client-credentials flow: no user login, no Premium needed for metadata.
 */

const API = 'https://api.spotify.com/v1';

interface SpImage {
  url: string;
  width: number | null;
}
interface SpArtist {
  id: string;
  name: string;
  images?: SpImage[];
  followers?: { total: number };
  genres?: string[];
}
interface SpAlbum {
  id: string;
  name: string;
  images: SpImage[];
  artists: SpArtist[];
  release_date?: string;
  tracks?: { items: SpTrack[]; next: string | null };
}
interface SpTrack {
  id: string | null;
  name: string;
  duration_ms: number;
  artists: SpArtist[];
  album?: SpAlbum;
  external_ids?: { isrc?: string };
  is_local?: boolean;
}

export function spotifyConfigured(): boolean {
  return Boolean(config.spotifyClientId && config.spotifyClientSecret);
}

let token: { value: string; expires: number } | null = null;
let tokenPromise: Promise<string> | null = null;

async function getToken(): Promise<string> {
  if (token && token.expires > Date.now() + 30_000) return token.value;
  tokenPromise ??= (async () => {
    const basic = Buffer.from(`${config.spotifyClientId}:${config.spotifyClientSecret}`).toString('base64');
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Spotify auth failed (${res.status}). Check SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
    return token.value;
  })().finally(() => {
    tokenPromise = null;
  });
  return tokenPromise;
}

export class SpotifyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function sp<T>(path: string, attempt = 0): Promise<T> {
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    headers: { Authorization: `Bearer ${await getToken()}` },
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 401 && attempt === 0) {
    token = null;
    return sp<T>(path, 1);
  }
  if (res.status === 429 && attempt < 2) {
    const wait = Math.min(10, Number(res.headers.get('retry-after') ?? 1)) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return sp<T>(path, attempt + 1);
  }
  if (!res.ok) throw new SpotifyError(res.status, `Spotify request failed (${res.status})`);
  return (await res.json()) as T;
}

/** Largest image, for crisp artwork; Spotify serves 640px covers. */
function cover(images: SpImage[] | undefined): string {
  return [...(images ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? '';
}

export function toTrack(t: SpTrack, album?: SpAlbum): Track | null {
  if (!t.id || t.is_local) return null;
  const al = t.album ?? album;
  return {
    videoId: '',
    spotifyId: t.id,
    isrc: t.external_ids?.isrc ?? null,
    title: t.name,
    artist: t.artists.map((a) => a.name).join(', '),
    album: al?.name ?? null,
    thumbnailUrl: cover(al?.images),
    durationSec: Math.round(t.duration_ms / 1000),
  };
}

const nonNull = <T>(x: T | null): x is T => x !== null;
const searchCache = new TtlCache<string, SearchResults>(300, 10 * 60_000);

export const spotify = {
  async search(query: string, type: 'songs' | 'artists' | 'albums'): Promise<SearchResults> {
    const key = `${type}:${query.toLowerCase()}`;
    const hit = searchCache.get(key);
    if (hit) return hit;
    const spType = type === 'songs' ? 'track' : type === 'artists' ? 'artist' : 'album';
    const q = encodeURIComponent(query);
    let body: { tracks?: { items: SpTrack[] }; artists?: { items: SpArtist[] }; albums?: { items: SpAlbum[] } };
    try {
      body = await sp(`/search?q=${q}&type=${spType}&limit=20`);
    } catch (e) {
      // Some app tiers cap the page size; retry with Spotify's smallest default.
      if (e instanceof SpotifyError && e.status === 400) body = await sp(`/search?q=${q}&type=${spType}&limit=10`);
      else throw e;
    }
    let result: SearchResults;
    if (type === 'songs') {
      result = { type, items: (body.tracks?.items ?? []).map((t) => toTrack(t)).filter(nonNull) };
    } else if (type === 'artists') {
      const items: ArtistResult[] = (body.artists?.items ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        thumbnailUrl: cover(a.images),
        subtitle: a.genres?.slice(0, 2).join(', ') || 'Artist',
      }));
      result = { type, items };
    } else {
      const items: AlbumResult[] = (body.albums?.items ?? []).map((a) => ({
        id: a.id,
        title: a.name,
        artist: a.artists.map((x) => x.name).join(', '),
        year: a.release_date?.slice(0, 4) ?? null,
        thumbnailUrl: cover(a.images),
      }));
      result = { type, items };
    }
    searchCache.set(key, result);
    return result;
  },

  async getAlbum(id: string): Promise<{ album: AlbumResult; tracks: Track[] }> {
    const al = await sp<SpAlbum>(`/albums/${id}`);
    const items = [...(al.tracks?.items ?? [])];
    let next = al.tracks?.next ?? null;
    while (next && items.length < 500) {
      const page = await sp<{ items: SpTrack[]; next: string | null }>(next);
      items.push(...page.items);
      next = page.next;
    }
    return {
      album: {
        id: al.id,
        title: al.name,
        artist: al.artists.map((a) => a.name).join(', '),
        year: al.release_date?.slice(0, 4) ?? null,
        thumbnailUrl: cover(al.images),
      },
      tracks: items.map((t) => toTrack(t, al)).filter(nonNull),
    };
  },

  /** Public playlist tracks via the API, falling back to the public embed page. */
  async getPlaylist(id: string): Promise<{ name: string; tracks: Track[] }> {
    try {
      const meta = await sp<{ name: string }>(`/playlists/${id}?fields=name`);
      const tracks: Track[] = [];
      let next: string | null = `/playlists/${id}/tracks?limit=100&additional_types=track`;
      while (next && tracks.length < 1000) {
        const page: { items: { track: SpTrack | null }[]; next: string | null } = await sp(next);
        for (const it of page.items) {
          const t = it.track ? toTrack(it.track) : null;
          if (t) tracks.push(t);
        }
        next = page.next;
      }
      return { name: meta.name, tracks };
    } catch (e) {
      // Spotify's own editorial playlists aren't served to new developer apps (404).
      if (e instanceof SpotifyError && (e.status === 404 || e.status === 403)) return playlistFromEmbed(id);
      throw e;
    }
  },
};

/**
 * Fallback for playlists the Web API refuses: the public embed widget ships its track list
 * as JSON inside the page. Metadata only (title, artists, duration), and limited to what the
 * widget shows (about 100 songs).
 */
async function playlistFromEmbed(id: string): Promise<{ name: string; tracks: Track[] }> {
  const res = await fetch(`https://open.spotify.com/embed/playlist/${id}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Hush personal music player)' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new SpotifyError(res.status, 'Playlist not found or private');
  const html = await res.text();
  const raw = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!raw) throw new SpotifyError(502, 'Could not read this playlist');
  const data = JSON.parse(raw) as {
    props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } };
  };
  const entity = data.props?.pageProps?.state?.data?.entity;
  if (!entity?.trackList) throw new SpotifyError(502, 'Could not read this playlist');
  const art = cover(entity.coverArt?.sources?.map((s) => ({ url: s.url, width: s.width ?? null })));
  const tracks = entity.trackList
    .map((t): Track | null => {
      const sid = t.uri?.split(':').pop() ?? null;
      if (!sid) return null;
      return {
        videoId: '',
        spotifyId: sid,
        isrc: null,
        title: t.title,
        artist: t.subtitle?.replace(/ /g, ' ') ?? 'Unknown artist',
        album: null,
        thumbnailUrl: art,
        durationSec: Math.round((t.duration ?? 0) / 1000),
      };
    })
    .filter(nonNull);
  return { name: entity.name ?? entity.title ?? 'Imported playlist', tracks };
}

interface EmbedEntity {
  name?: string;
  title?: string;
  coverArt?: { sources?: { url: string; width?: number }[] };
  trackList?: { uri?: string; title: string; subtitle?: string; duration?: number }[];
}

export async function spotifyHealth(): Promise<{ configured: boolean; ok: boolean; error: string | null }> {
  if (!spotifyConfigured()) return { configured: false, ok: false, error: null };
  try {
    await getToken();
    return { configured: true, ok: true, error: null };
  } catch (e) {
    return { configured: true, ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
