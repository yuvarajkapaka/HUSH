import { create } from 'zustand';
import type { Lyrics, Track } from '@hush/shared';
import { imgUrl, streamUrl } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { getSong, listSongs, removeSong, requestPersistence, saveLyrics, saveSong } from '../lib/offline.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { useUi } from './uiStore.ts';

interface DownloadState {
  /** videoIds stored on this device. */
  saved: Set<string>;
  songs: { track: Track; size: number; savedAt: number }[];
  /** videoId → 0..1 while downloading. */
  progress: Record<string, number>;
  load(): Promise<void>;
  download(tracks: Track[]): Promise<void>;
  remove(videoId: string): Promise<void>;
}

let queue: Promise<void> = Promise.resolve();

export const useDownloads = create<DownloadState>()((set, get) => {
  const setProgress = (id: string, p: number | null) =>
    set((s) => {
      const progress = { ...s.progress };
      if (p === null) delete progress[id];
      else progress[id] = p;
      return { progress };
    });

  /** Fetches the full audio file (the cache streams it), with progress. */
  const fetchAudio = async (t: Track): Promise<{ blob: Blob; mime: string }> => {
    const res = await fetch(streamUrl(t.videoId, audioEngine.format));
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (total) setProgress(t.videoId, got / total);
    }
    const mime = res.headers.get('content-type') ?? 'audio/webm';
    return { blob: new Blob(chunks, { type: mime }), mime };
  };

  const downloadOne = async (raw: Track) => {
    const t = await ensureResolved(raw);
    if (get().saved.has(t.videoId)) return;
    setProgress(t.videoId, 0);
    try {
      const { blob, mime } = await fetchAudio(t);
      await saveSong({ videoId: t.videoId, track: t, mimeType: mime, blob, size: blob.size, savedAt: Date.now() });
      // Lyrics and artwork too, so Now Playing looks complete offline.
      const lyrics = await fetch(`/api/lyrics?${new URLSearchParams({ title: t.title, artist: t.artist, duration: String(t.durationSec) })}`)
        .then((r) => (r.ok ? (r.json() as Promise<Lyrics>) : null))
        .catch(() => null);
      if (lyrics) await saveLyrics(t.videoId, lyrics);
      void fetch(imgUrl(t.thumbnailUrl)).catch(() => {});
      set((s) => ({ saved: new Set(s.saved).add(t.videoId) }));
    } finally {
      setProgress(t.videoId, null);
    }
  };

  return {
    saved: new Set(),
    songs: [],
    progress: {},

    async load() {
      const songs = await listSongs();
      set({ songs, saved: new Set(songs.map((s) => s.track.videoId)) });
    },

    async download(tracks) {
      void requestPersistence();
      // One at a time, in order: gentle on the server and on phone storage.
      let failed = 0;
      for (const t of tracks) {
        queue = queue.then(() => downloadOne(t).catch(() => void failed++));
      }
      await queue;
      await get().load();
      if (failed) useUi.getState().showToast(`${failed} ${failed === 1 ? 'song' : 'songs'} couldn't be downloaded`);
    },

    async remove(videoId) {
      await removeSong(videoId);
      await get().load();
    },
  };
});

// Downloaded songs play from the device instead of the network.
audioEngine.setOfflineSource((videoId) =>
  useDownloads.getState().saved.has(videoId) ? getSong(videoId).then((s) => s?.blob ?? null) : null,
);
