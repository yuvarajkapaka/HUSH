import type { Track, User } from '@hush/shared';
import { SPOTIFY_ID_RE, VIDEO_ID_RE } from '@hush/shared';
import { HttpError } from './http.ts';

const USER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

function str(v: unknown, field: string, max: number): string {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `Missing ${field}`);
  return v.trim().slice(0, max);
}

export function parseUserId(v: unknown): string {
  if (typeof v !== 'string' || !USER_ID_RE.test(v)) throw new HttpError(401, 'Missing or invalid user');
  return v.toLowerCase();
}

export function parseUser(body: unknown): User {
  const b = (body ?? {}) as Record<string, unknown>;
  const avatarColor = str(b.avatarColor, 'avatarColor', 7);
  if (!COLOR_RE.test(avatarColor)) throw new HttpError(400, 'Invalid colour');
  return { id: parseUserId(b.id), name: str(b.name, 'name', 32), avatarColor };
}

/** Tracks come from clients, so every field is checked before it's stored or shared. */
export function parseTrack(v: unknown): Track {
  const t = (v ?? {}) as Record<string, unknown>;
  if (typeof t.videoId !== 'string' || !VIDEO_ID_RE.test(t.videoId)) throw new HttpError(400, 'Invalid track');
  return parseFields(t, t.videoId);
}

/** Like parseTrack, but also accepts an unresolved Spotify track (empty videoId + spotifyId). */
export function parseCatalogueTrack(v: unknown): Track {
  const t = (v ?? {}) as Record<string, unknown>;
  if (typeof t.videoId === 'string' && VIDEO_ID_RE.test(t.videoId)) return parseFields(t, t.videoId);
  if (typeof t.spotifyId !== 'string' || !SPOTIFY_ID_RE.test(t.spotifyId)) throw new HttpError(400, 'Invalid track');
  return parseFields(t, '');
}

function parseFields(t: Record<string, unknown>, videoId: string): Track {
  const thumb = typeof t.thumbnailUrl === 'string' ? t.thumbnailUrl : '';
  const duration = Number(t.durationSec);
  return {
    videoId,
    spotifyId: typeof t.spotifyId === 'string' && SPOTIFY_ID_RE.test(t.spotifyId) ? t.spotifyId : null,
    isrc: typeof t.isrc === 'string' && /^[A-Z0-9]{12}$/i.test(t.isrc) ? t.isrc.toUpperCase() : null,
    title: str(t.title, 'title', 300),
    artist: typeof t.artist === 'string' ? t.artist.slice(0, 300) : 'Unknown artist',
    album: typeof t.album === 'string' && t.album ? t.album.slice(0, 300) : null,
    thumbnailUrl: /^https:\/\//.test(thumb) ? thumb.slice(0, 1000) : '',
    durationSec: Number.isFinite(duration) ? Math.max(0, Math.min(86_400, Math.round(duration))) : 0,
  };
}

export function parseName(v: unknown): string {
  return str(v, 'name', 60);
}
