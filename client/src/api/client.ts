import type {
  HistoryPage,
  Profile,
  AlbumResult,
  AudioFormat,
  HealthStatus,
  HomeFeed,
  ImportJob,
  PlaylistDetail,
  PlaylistSummary,
  SearchResponse,
  SearchType,
  Track,
  User,
} from '@hush/shared';
import { loadUser } from '../lib/user.ts';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The server is locked with an invite code and this browser hasn't entered it yet. */
export function goToInvite(): void {
  if (location.pathname.startsWith('/invite')) return;
  location.assign(`/invite?next=${encodeURIComponent(location.pathname + location.search)}`);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const user = loadUser();
  if (user) headers.set('x-user-id', user.id);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const res = await fetch(`/api${path}`, { ...init, headers, credentials: 'same-origin' });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
    if (res.status === 401 && body?.code === 'invite_required') goToInvite();
    throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });
const enc = encodeURIComponent;

export const api = {
  health: () => request<HealthStatus>('/health'),
  search: (q: string, type: SearchType, signal?: AbortSignal) =>
    request<SearchResponse>(`/search?q=${enc(q)}&type=${type}`, { signal }),
  /** Songs to keep playing after `track` (Spotify, or YouTube Music while Spotify is unavailable). */
  radio: (track: Track) => request<Track[]>('/radio', { method: 'POST', ...json({ track }) }),
  album: (id: string) => request<{ album: AlbumResult; tracks: Track[] }>(`/album/${enc(id)}`),
  resolve: (track: Track) => request<Track>('/resolve', { method: 'POST', ...json({ track }) }),
  importPlaylist: (url: string) => request<ImportJob>('/playlists/import', { method: 'POST', ...json({ url }) }),
  importStatus: (id: string) => request<ImportJob>(`/imports/${enc(id)}`),
  prefetch: (id: string, format: AudioFormat) =>
    request<{ status: string }>(`/prefetch/${enc(id)}?format=${format}`, { method: 'POST' }),

  // Library (phase 4)
  register: (user: User & { pin?: string }) => request<User>('/users', { method: 'POST', ...json(user) }),
  login: (name: string, pin: string) => request<User>('/account/login', { method: 'POST', ...json({ name, pin }) }),
  setPin: (pin: string) => request<User>('/account/pin', { method: 'POST', ...json({ pin }) }),
  home: () => request<HomeFeed>('/home'),
  /** Quick picks on their own: they need a slow catalogue call, so Home doesn't wait for them. */
  homePicks: () => request<Track[]>('/home/picks'),
  recordPlay: (track: Track) => request<void>('/history', { method: 'POST', ...json({ track }) }),
  history: (before?: string) => request<HistoryPage>(`/history${before ? `?before=${enc(before)}` : ''}`),
  removeHistory: (id: string) => request<void>(`/history/${enc(id)}`, { method: 'DELETE' }),
  clearHistory: () => request<void>('/history', { method: 'DELETE' }),
  /** This device's running total of seconds heard. `keepalive` lets it finish as the app closes. */
  reportListening: (device: string, seconds: number) =>
    request<void>('/listening', { method: 'POST', keepalive: true, ...json({ device, seconds }) }),
  profile: () => request<Profile>('/profile'),
  likes: () => request<Track[]>('/likes'),
  like: (track: Track) => request<void>(`/likes/${enc(track.videoId)}`, { method: 'POST', ...json({ track }) }),
  unlike: (id: string) => request<void>(`/likes/${enc(id)}`, { method: 'DELETE' }),
  playlists: () => request<PlaylistSummary[]>('/playlists'),
  playlist: (id: string) => request<PlaylistDetail>(`/playlists/${enc(id)}`),
  createPlaylist: (name: string, tracks: Track[] = []) =>
    request<PlaylistDetail>('/playlists', { method: 'POST', ...json({ name, tracks }) }),
  renamePlaylist: (id: string, name: string) =>
    request<PlaylistDetail>(`/playlists/${enc(id)}`, { method: 'PATCH', ...json({ name }) }),
  deletePlaylist: (id: string) => request<void>(`/playlists/${enc(id)}`, { method: 'DELETE' }),
  addToPlaylist: (id: string, track: Track) =>
    request<PlaylistDetail>(`/playlists/${enc(id)}/tracks`, { method: 'POST', ...json({ track }) }),
  setPlaylistTracks: (id: string, videoIds: string[]) =>
    request<PlaylistDetail>(`/playlists/${enc(id)}/tracks`, { method: 'PUT', ...json({ videoIds }) }),
};

export function streamUrl(videoId: string, format: AudioFormat): string {
  return `/api/stream/${enc(videoId)}?format=${format}`;
}

/** Album art goes through the server so colours can be sampled (same-origin) and cached. */
export function imgUrl(url: string, size = 544): string {
  if (!url) return '';
  const sized = url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`);
  return `/api/img?u=${enc(sized)}`;
}
