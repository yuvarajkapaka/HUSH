import { create } from 'zustand';
import type { PlaylistSummary, Track } from '@hush/shared';
import { ensureResolved } from '../lib/resolve.ts';
import { api } from '../api/client.ts';
import { useUi } from './uiStore.ts';

/** Liked songs are found by YouTube id or Spotify id, so search results show the heart too. */
function idsOf(tracks: Track[]): Set<string> {
  const ids = new Set<string>();
  for (const t of tracks) {
    if (t.videoId) ids.add(t.videoId);
    if (t.spotifyId) ids.add(`sp:${t.spotifyId}`);
  }
  return ids;
}

export function isLikedIn(ids: Set<string>, t: Track): boolean {
  return (t.videoId !== '' && ids.has(t.videoId)) || (!!t.spotifyId && ids.has(`sp:${t.spotifyId}`));
}

interface LibraryState {
  likedIds: Set<string>;
  liked: Track[];
  playlists: PlaylistSummary[];
  loaded: boolean;
  load(): Promise<void>;
  toggleLike(track: Track): void;
  refreshPlaylists(): Promise<void>;
}

export const useLibrary = create<LibraryState>()((set, get) => ({
  likedIds: new Set(),
  liked: [],
  playlists: [],
  loaded: false,

  async load() {
    const [liked, playlists] = await Promise.all([api.likes(), api.playlists()]);
    set({ liked, likedIds: idsOf(liked), playlists, loaded: true });
  },

  toggleLike(track) {
    const { likedIds, liked } = get();
    const wasLiked = isLikedIn(likedIds, track);
    const nextLiked = wasLiked ? liked.filter((t) => !isLikedIn(idsOf([track]), t)) : [track, ...liked];
    // Optimistic: the heart reacts instantly, and rolls back if the server says no.
    set({ likedIds: idsOf(nextLiked), liked: nextLiked });
    const req = ensureResolved(track).then((t) => {
      if (!wasLiked && t !== track) {
        // Store the playable version so Liked songs can play straight away.
        const l = get().liked.map((x) => (x === track ? t : x));
        set({ liked: l, likedIds: idsOf(l) });
      }
      return wasLiked ? api.unlike(t.videoId) : api.like(t);
    });
    req.catch(() => {
      set({ likedIds, liked });
      useUi.getState().showToast("Couldn't update your likes");
    });
  },

  async refreshPlaylists() {
    set({ playlists: await api.playlists() });
  },
}));
