import type { AlbumResult, ArtistResult, Track } from '@hush/shared';
import { SPOTIFY_ID_RE } from '@hush/shared';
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
    readonly reason?: 'premium',
  ) {
    super(message);
  }
}

const PREMIUM_MESSAGE =
  'Spotify only lets apps owned by a Premium account use its catalogue. Upgrade the Spotify account that created the app (it can take a few hours to apply), or create the app from a Premium account.';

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
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    // Spotify serves its Web API only to apps whose owner has an active Premium subscription.
    if (res.status === 403 && /premium subscription required/i.test(body)) throw new SpotifyError(403, PREMIUM_MESSAGE, 'premium');
    throw new SpotifyError(res.status, `Spotify request failed (${res.status})`);
  }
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

const radioCache = new TtlCache<string, Track[]>(300, 30 * 60_000);
const discoverCache = new TtlCache<string, Track[]>(4, 60 * 60_000);

async function searchTracks(q: string, limit = 20, offset = 0): Promise<Track[]> {
  const path = (n: number) => `/search?q=${encodeURIComponent(q)}&type=track&limit=${n}&offset=${offset}`;
  let body: { tracks?: { items: SpTrack[] } };
  try {
    body = await sp(path(limit));
  } catch (e) {
    if (e instanceof SpotifyError && e.status === 400) body = await sp(path(10));
    else throw e;
  }
  return (body.tracks?.items ?? []).map((t) => toTrack(t)).filter(nonNull);
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]|-.*$/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Takes one from each list in turn, skipping repeats of the same song. */
function interleave(pools: Track[][], exclude: Track): Track[] {
  const seen = new Set<string>([exclude.spotifyId ?? '', `${norm(exclude.title)}|${norm(exclude.artist.split(',')[0] ?? '')}`]);
  const out: Track[] = [];
  for (let i = 0; pools.some((p) => i < p.length); i++) {
    for (const pool of pools) {
      const t = pool[i];
      if (!t) continue;
      const k = `${norm(t.title)}|${norm(t.artist.split(',')[0] ?? '')}`;
      if (seen.has(t.spotifyId ?? '') || seen.has(k)) continue;
      seen.add(t.spotifyId ?? '');
      seen.add(k);
      out.push(t);
    }
  }
  return out;
}

export const spotify = {
  /**
   * Songs to play after `seed`. Spotify retired its recommendations and related-artists APIs
   * for new apps, so this mixes the seed's artists with their genres for variety.
   */
  async radio(seed: Track): Promise<Track[]> {
    const key = seed.spotifyId ?? `${seed.title}|${seed.artist}`.toLowerCase();
    const hit = radioCache.get(key);
    if (hit) return hit;

    let artists: SpArtist[] = [];
    if (seed.spotifyId && SPOTIFY_ID_RE.test(seed.spotifyId)) {
      artists = (await sp<SpTrack>(`/tracks/${seed.spotifyId}`).catch(() => null))?.artists ?? [];
    }
    if (!artists.length) {
      const name = seed.artist.split(',')[0]?.trim();
      if (name) {
        const r = await sp<{ artists?: { items: SpArtist[] } }>(`/search?q=${encodeURIComponent(name)}&type=artist&limit=1`).catch(() => null);
        artists = r?.artists?.items.slice(0, 1) ?? [];
      }
    }

    const pools: Track[][] = [];
    for (const a of artists.slice(0, 2)) pools.push(await searchTracks(`artist:"${a.name}"`).catch(() => []));
    const primary = artists[0];
    const genres = primary ? ((await sp<SpArtist>(`/artists/${primary.id}`).catch(() => null))?.genres ?? []) : [];
    for (const g of genres.slice(0, 2)) {
      // A random page so the same genre doesn't always give the same songs.
      pools.push(await searchTracks(`genre:"${g}"`, 20, Math.floor(Math.random() * 40)).catch(() => []));
    }
    // Spread genre picks between the artist's own songs.
    const mixed = interleave(pools.length > 1 ? [pools[0] ?? [], ...pools.slice(1)] : pools, seed).slice(0, 30);
    radioCache.set(key, mixed);
    return mixed;
  },

  /** Something to play on a fresh account: popular songs from this year. */
  async discover(): Promise<Track[]> {
    const year = new Date().getFullYear();
    const hit = discoverCache.get(String(year));
    if (hit) return hit;
    const tracks = await searchTracks(`year:${year}`);
    discoverCache.set(String(year), tracks);
    return tracks;
  },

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
  /**
   * A playlist's songs. Tries the Web API first (full list, per-song artwork); if that fails for any
   * reason (no keys, the Premium rule, rate limits, Spotify down) it reads the public embed page instead.
   * `sharedCover` means every song carries the playlist cover for now (see trackArtwork).
   */
  async getPlaylist(id: string): Promise<{ name: string; tracks: Track[]; sharedCover: boolean }> {
    if (!spotifyConfigured()) return playlistFromEmbed(id);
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
      return { name: meta.name, tracks, sharedCover: false };
    } catch (e) {
      console.warn(`[import] Spotify Web API failed for ${id} (${e instanceof Error ? e.message.slice(0, 80) : e}); reading the public embed instead`);
      return playlistFromEmbed(id);
    }
  },
};

/**
 * Fallback for playlists the Web API refuses: the public embed widget ships its track list
 * as JSON inside the page. Metadata only (title, artists, duration), and limited to what the
 * widget shows (about 100 songs).
 */
async function playlistFromEmbed(id: string): Promise<{ name: string; tracks: Track[]; sharedCover: boolean }> {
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
  // A missing, deleted or private playlist still gets a 200 page, just without a track list.
  if (!entity?.trackList) throw new SpotifyError(404, 'Playlist not found or private');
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
  return { name: entity.name ?? entity.title ?? 'Imported playlist', tracks, sharedCover: true };
}

const artCache = new Map<string, string | null>();

/**
 * One song's own cover via Spotify's public oEmbed endpoint (no keys, no Premium), upgraded from
 * 300px to the 640px version of the same image. Null if Spotify doesn't answer quickly.
 */
export async function trackArtwork(spotifyId: string): Promise<string | null> {
  if (!/^[A-Za-z0-9]{22}$/.test(spotifyId)) return null;
  if (artCache.has(spotifyId)) return artCache.get(spotifyId) ?? null;
  let url: string | null = null;
  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${spotifyId}`)}`, {
      signal: AbortSignal.timeout(4_000),
    });
    if (res.ok) {
      const thumb = ((await res.json()) as { thumbnail_url?: unknown }).thumbnail_url;
      const hash = typeof thumb === 'string' ? /\/image\/(ab67616d[0-9a-f]{8})([0-9a-f]{24,})$/.exec(thumb) : null;
      // ab67616d00001e02… is the 300px album image; ab67616d0000b273… is the 640px one.
      url = hash ? `https://i.scdn.co/image/ab67616d0000b273${hash[2]}` : typeof thumb === 'string' && thumb.startsWith('https://') ? thumb : null;
    }
  } catch {
    /* slow or offline: keep the playlist cover */
  }
  if (artCache.size > 5000) artCache.clear();
  artCache.set(spotifyId, url);
  return url;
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
    // Logging in isn't enough: Spotify can accept the keys and still refuse catalogue requests.
    await sp('/search?q=a&type=track&limit=1');
    return { configured: true, ok: true, error: null };
  } catch (e) {
    return { configured: true, ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
