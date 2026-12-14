import { create } from 'zustand';
import type { PlaylistSummary, Track } from '@hush/shared';
import { api } from '../api/client.ts';
import { useUi } from './uiStore.ts';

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
    set({ liked, likedIds: new Set(liked.map((t) => t.videoId)), playlists, loaded: true });
  },

  toggleLike(track) {
    const { likedIds, liked } = get();
    const wasLiked = likedIds.has(track.videoId);
    const nextIds = new Set(likedIds);
    if (wasLiked) nextIds.delete(track.videoId);
    else nextIds.add(track.videoId);
    // Optimistic: the heart reacts instantly, and rolls back if the server says no.
    set({
      likedIds: nextIds,
      liked: wasLiked ? liked.filter((t) => t.videoId !== track.videoId) : [track, ...liked],
    });
    const req = wasLiked ? api.unlike(track.videoId) : api.like(track);
    req.catch(() => {
      set({ likedIds, liked });
      useUi.getState().showToast("Couldn't update your likes");
    });
  },

  async refreshPlaylists() {
    set({ playlists: await api.playlists() });
  },
}));
