import { create } from 'zustand';
import { isResolved, sameTrack, type Track } from '@hush/shared';
import { api } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { consumeEndOfSong } from './sleepStore.ts';
import { useUi } from './uiStore.ts';

export type RepeatMode = 'off' | 'all' | 'one';

/** Queue entries carry their own id so the same song can appear twice (and Reorder keys stay stable). */
export interface QueueEntry {
  uid: string;
  track: Track;
}

/**
 * When a Jam room is active, transport controls go to the room instead of the local queue.
 * The Jam module installs this; solo playback leaves it null.
 */
export interface RemoteController {
  togglePlay(): void;
  next(): void;
  previous(): void;
  seek(sec: number): void;
  playNow(track: Track): void;
  addToQueue(track: Track): void;
  reorder(uids: string[]): void;
  remove(uid: string): void;
}

/** True while transport controls are routed to a Jam room. */
export const isRemote = (): boolean => remote !== null;

let remote: RemoteController | null = null;
export function setRemoteController(c: RemoteController | null): void {
  remote = c;
}

interface PlayerState {
  queue: QueueEntry[];
  /** Order before shuffling, used to restore it. */
  original: QueueEntry[];
  index: number;
  isPlaying: boolean;
  isBuffering: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  nowPlayingOpen: boolean;
  queueOpen: boolean;
  error: string | null;

  playTracks(tracks: Track[], startIndex?: number, opts?: { shuffle?: boolean }): void;
  playTrack(track: Track): void;
  togglePlay(): void;
  next(auto?: boolean): void;
  previous(): void;
  seek(sec: number): void;
  jumpTo(uid: string): void;
  toggleShuffle(): void;
  cycleRepeat(): void;
  addToQueue(track: Track): void;
  playNext(track: Track): void;
  removeFromQueue(uid: string): void;
  reorderUpcoming(upcoming: QueueEntry[]): void;
  setNowPlayingOpen(open: boolean): void;
  setQueueOpen(open: boolean): void;
}

let uidCounter = 0;
const entry = (track: Track): QueueEntry => ({ uid: `q${++uidCounter}`, track });

function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

export const currentTrack = (s: Pick<PlayerState, 'queue' | 'index'>): Track | null => s.queue[s.index]?.track ?? null;

export const usePlayer = create<PlayerState>()((set, get) => {
  /** Swaps in the resolved (playable) version of a queue entry everywhere it appears. */
  const replaceEntryTrack = (uid: string, track: Track) =>
    set((s) => ({
      queue: s.queue.map((e) => (e.uid === uid ? { ...e, track } : e)),
      original: s.original.map((e) => (e.uid === uid ? { ...e, track } : e)),
    }));

  let startToken = 0;
  /** Loads queue[index] into the engine and starts it, matching it to YouTube first if needed. */
  const start = (index: number, autoplay = true) => {
    const e = get().queue[index];
    if (!e) return;
    const token = ++startToken;
    prefetchedFor = null;
    set({ index, position: 0, duration: e.track.durationSec, isBuffering: true, error: null, isPlaying: autoplay });
    if (!isResolved(e.track)) audioEngine.pause();
    void ensureResolved(e.track).then(
      (track) => {
        if (token !== startToken) return; // the user moved on meanwhile
        if (track !== e.track) replaceEntryTrack(e.uid, track);
        audioEngine.load(track.videoId);
        if (autoplay) void audioEngine.play().catch(() => set({ isPlaying: false, isBuffering: false }));
        void api.recordPlay(track).catch(() => {});
      },
      () => {
        if (token !== startToken) return;
        useUi.getState().showToast(`Couldn't find “${e.track.title}” — skipping`);
        set({ isBuffering: false });
        // Skip ahead unless this was the last song.
        if (index < get().queue.length - 1) start(index + 1, autoplay);
        else set({ isPlaying: false });
      },
    );
  };

  /** Appends "radio" songs related to `seed` when the queue runs dry. */
  const extendWithRadio = async (seed: Track): Promise<boolean> => {
    try {
      const queued = get().queue.map((e) => e.track);
      const more = (await api.radio(seed)).filter((t) => !queued.some((q) => sameTrack(q, t))).slice(0, 25);
      if (!more.length) return false;
      const entries = more.map(entry);
      set((s) => ({ queue: [...s.queue, ...entries], original: [...s.original, ...entries] }));
      return true;
    } catch {
      return false;
    }
  };

  return {
    queue: [],
    original: [],
    index: 0,
    isPlaying: false,
    isBuffering: false,
    position: 0,
    duration: 0,
    shuffle: false,
    repeat: 'off',
    nowPlayingOpen: false,
    queueOpen: false,
    error: null,

    playTracks(tracks, startIndex = 0, opts = {}) {
      if (!tracks.length) return;
      if (opts.shuffle) {
        set({ shuffle: true });
        startIndex = Math.floor(Math.random() * tracks.length);
      }
      if (remote) {
        const first = tracks[startIndex];
        if (first) remote.playNow(first);
        for (const t of tracks.slice(startIndex + 1)) remote.addToQueue(t);
        return;
      }
      const entries = tracks.map(entry);
      const first = entries[startIndex] as QueueEntry;
      const rest = entries.filter((_, i) => i !== startIndex);
      const queue = get().shuffle ? [first, ...shuffled(rest)] : entries;
      set({ original: entries, queue });
      start(get().shuffle ? 0 : startIndex);
    },

    playTrack(track) {
      if (remote) {
        remote.playNow(track);
        return;
      }
      get().playTracks([track]);
      // Radio needs a YouTube id to seed "up next".
      void ensureResolved(track).then(extendWithRadio, () => {});
    },

    togglePlay() {
      if (remote) return remote.togglePlay();
      const s = get();
      if (!currentTrack(s)) return;
      if (audioEngine.paused) {
        if (!audioEngine.videoId) start(s.index);
        else {
          set({ isPlaying: true });
          void audioEngine.play().catch(() => set({ isPlaying: false }));
        }
      } else {
        set({ isPlaying: false });
        audioEngine.pause();
      }
    },

    next(auto = false) {
      if (remote && !auto) return remote.next();
      if (remote) return; // in a Jam the server decides what plays next
      const s = get();
      if (auto && s.repeat === 'one') {
        audioEngine.seek(0);
        void audioEngine.play();
        return;
      }
      if (s.index < s.queue.length - 1) return start(s.index + 1);
      if (s.repeat === 'all' && s.queue.length) return start(0);
      const seed = currentTrack(s);
      if (!seed || !isResolved(seed)) return set({ isPlaying: false });
      void extendWithRadio(seed).then((added) => {
        if (added) start(get().index + 1);
        else set({ isPlaying: false });
      });
    },

    previous() {
      if (remote) return remote.previous();
      const s = get();
      if (audioEngine.currentTime > 3 || s.index === 0) {
        audioEngine.seek(0);
        set({ position: 0 });
        return;
      }
      start(s.index - 1);
    },

    seek(sec) {
      if (remote) return remote.seek(sec);
      audioEngine.seek(sec);
      set({ position: sec });
    },

    jumpTo(uid) {
      if (remote) return; // a Jam plays in the room's order
      const i = get().queue.findIndex((e) => e.uid === uid);
      if (i >= 0) start(i);
    },

    toggleShuffle() {
      if (remote) return;
      const s = get();
      if (!s.shuffle) {
        const head = s.queue.slice(0, s.index + 1);
        set({ shuffle: true, queue: [...head, ...shuffled(s.queue.slice(s.index + 1))] });
      } else {
        const cur = s.queue[s.index];
        const index = Math.max(0, s.original.findIndex((e) => e.uid === cur?.uid));
        set({ shuffle: false, queue: s.original, index });
      }
    },

    cycleRepeat() {
      if (remote) return;
      const order: RepeatMode[] = ['off', 'all', 'one'];
      set((s) => ({ repeat: order[(order.indexOf(s.repeat) + 1) % order.length] as RepeatMode }));
    },

    addToQueue(track) {
      if (remote) return remote.addToQueue(track);
      const e = entry(track);
      const wasEmpty = get().queue.length === 0;
      set((s) => ({ queue: [...s.queue, e], original: [...s.original, e] }));
      if (wasEmpty) start(0);
    },

    playNext(track) {
      if (remote) return remote.addToQueue(track);
      const s = get();
      if (!s.queue.length) return get().playTrack(track);
      const e = entry(track);
      const cur = s.queue[s.index];
      const oi = s.original.findIndex((x) => x.uid === cur?.uid);
      set({
        queue: [...s.queue.slice(0, s.index + 1), e, ...s.queue.slice(s.index + 1)],
        original: [...s.original.slice(0, oi + 1), e, ...s.original.slice(oi + 1)],
      });
    },

    removeFromQueue(uid) {
      if (remote) return remote.remove(uid);
      const s = get();
      const i = s.queue.findIndex((e) => e.uid === uid);
      if (i < 0 || i === s.index) return;
      set({
        queue: s.queue.filter((e) => e.uid !== uid),
        original: s.original.filter((e) => e.uid !== uid),
        index: i < s.index ? s.index - 1 : s.index,
      });
    },

    reorderUpcoming(upcoming) {
      const s = get();
      if (remote) {
        // Show the new order right away; the room's next state confirms it.
        set({ queue: [...s.queue.slice(0, s.index + 1), ...upcoming] });
        return remote.reorder(upcoming.map((e) => e.uid));
      }
      const queue = [...s.queue.slice(0, s.index + 1), ...upcoming];
      set(s.shuffle ? { queue } : { queue, original: queue });
    },

    setNowPlayingOpen: (open) => set({ nowPlayingOpen: open, queueOpen: open ? get().queueOpen : false }),
    setQueueOpen: (open) => set({ queueOpen: open }),
  };
});

/* ------------------------------------------------------------------ */
/* Engine → store wiring                                               */
/* ------------------------------------------------------------------ */

let prefetchedFor: string | null = null;

function maybePrefetch(): void {
  const s = usePlayer.getState();
  const d = audioEngine.duration || s.duration;
  if (!d || audioEngine.currentTime / d < 0.7) return;
  const cur = currentTrack(s);
  const nextEntry = s.queue[s.index + 1] ?? (s.repeat === 'all' ? s.queue[0] : undefined);
  if (!cur || !nextEntry || prefetchedFor === cur.videoId) return;
  prefetchedFor = cur.videoId;
  // Match the next song (if it's from Spotify) and start caching its audio.
  void ensureResolved(nextEntry.track)
    .then((t) => {
      if (t !== nextEntry.track) {
        usePlayer.setState((st) => ({
          queue: st.queue.map((e) => (e.uid === nextEntry.uid ? { ...e, track: t } : e)),
          original: st.original.map((e) => (e.uid === nextEntry.uid ? { ...e, track: t } : e)),
        }));
      }
      return api.prefetch(t.videoId, audioEngine.format);
    })
    .catch(() => {});
}

audioEngine.on('timeupdate', () => {
  usePlayer.setState({ position: audioEngine.currentTime });
  maybePrefetch();
});
audioEngine.on('durationchange', () => {
  if (audioEngine.duration) usePlayer.setState({ duration: audioEngine.duration });
});
audioEngine.on('playing', () => usePlayer.setState({ isBuffering: false, isPlaying: true }));
audioEngine.on('waiting', () => usePlayer.setState({ isBuffering: true }));
audioEngine.on('pause', () => usePlayer.setState({ isPlaying: false }));
audioEngine.on('ended', () => {
  if (!isRemote() && consumeEndOfSong()) return; // sleep timer: stop here
  usePlayer.getState().next(true);
});
audioEngine.on('error', () => {
  if (!audioEngine.videoId) return;
  usePlayer.setState({ isBuffering: false, isPlaying: false, error: "This song couldn't be loaded" });
});
