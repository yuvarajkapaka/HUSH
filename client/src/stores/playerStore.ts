import { create } from 'zustand';
import { isResolved, sameTrack, type Track } from '@hush/shared';
import { api } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { similarSongs } from '../lib/similar.ts';
import { consumeEndOfSong } from './sleepStore.ts';
import { useUi } from './uiStore.ts';

export type RepeatMode = 'off' | 'all' | 'one';
/** The queue panel's two lists: what's coming, and suggestions like the current song. */
export type QueueTab = 'queue' | 'similar';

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
  queueTab: QueueTab;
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
  /** Opens on Up next unless told otherwise. */
  setQueueOpen(open: boolean, tab?: QueueTab): void;
  setQueueTab(tab: QueueTab): void;
  /**
   * Makes sure something is queued after the current song, fetching "radio" songs if not.
   * Called while a song plays, so the next one is ready before it ends: on a phone with the screen off,
   * a request made in the silence after a song often never finishes, and the music just stops.
   */
  ensureUpNext(): void;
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

  /** Bumped whenever a new queue replaces the old one, so a late radio answer can't land in the wrong queue. */
  let queueGen = 0;
  let radioReq: { id: string; gen: number; p: Promise<boolean> } | null = null;
  let radioFailed: { id: string; at: number } | null = null;

  /** Appends "radio" songs related to `seed` when the queue runs dry. One request per seed at a time. */
  const extendWithRadio = (seed: Track): Promise<boolean> => {
    if (radioReq && radioReq.id === seed.videoId && radioReq.gen === queueGen) return radioReq.p;
    const gen = queueGen;
    const p = (async () => {
      try {
        const songs = await similarSongs(seed);
        if (gen !== queueGen) return false; // the person started something else meanwhile
        const queued = get().queue.map((e) => e.track);
        const more = songs.filter((t) => !queued.some((q) => sameTrack(q, t))).slice(0, 25);
        if (!more.length) throw new Error('no radio songs');
        const entries = more.map(entry);
        set((s) => ({ queue: [...s.queue, ...entries], original: [...s.original, ...entries] }));
        radioFailed = null;
        return true;
      } catch {
        radioFailed = { id: seed.videoId, at: Date.now() };
        return false;
      }
    })();
    radioReq = { id: seed.videoId, gen, p };
    void p.finally(() => {
      if (radioReq?.p === p) radioReq = null;
    });
    return p;
  };

  /** A new queue: forget any radio request made for the old one. */
  const newQueue = () => {
    queueGen++;
    radioReq = null;
    radioFailed = null;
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
    queueTab: 'queue',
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
      newQueue();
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
      const gen = queueGen;
      const tryRadio = async (attempt: number): Promise<void> => {
        const added = await extendWithRadio(seed);
        if (gen !== queueGen) return; // something else is playing now
        if (added) return start(get().index + 1);
        if (attempt === 0) {
          window.setTimeout(() => void tryRadio(1), 3000);
          return;
        }
        set({ isPlaying: false });
        useUi.getState().showToast("Couldn't find more songs to play");
      };
      void tryRadio(0);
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
    // The tab only changes on opening, so the panel doesn't flip lists while it slides away.
    setQueueOpen: (open, tab = 'queue') => set(open ? { queueOpen: true, queueTab: tab } : { queueOpen: false }),
    setQueueTab: (tab) => set({ queueTab: tab }),

    ensureUpNext() {
      if (remote) return; // in a Jam the server decides what plays next
      const s = get();
      if (s.repeat !== 'off' || s.index < s.queue.length - 1) return;
      const seed = currentTrack(s);
      if (!seed || !isResolved(seed)) return;
      // Just failed for this song? Give the server a moment rather than asking on every tick.
      if (radioFailed?.id === seed.videoId && Date.now() - radioFailed.at < 20_000) return;
      void extendWithRadio(seed);
    },
  };
});

/* ------------------------------------------------------------------ */
/* Engine → store wiring                                               */
/* ------------------------------------------------------------------ */

let prefetchedFor: string | null = null;

function maybePrefetch(): void {
  const s = usePlayer.getState();
  const d = audioEngine.duration || s.duration;
  // Nothing queued after this song (the radio request failed, or never ran)? Get some while it still plays.
  if (audioEngine.currentTime > 10 && !isRemote()) s.ensureUpNext();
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

/** The song that last failed, and how many have failed in a row: a server that's down shouldn't burn through the queue. */
let failedId: string | null = null;
let failuresInARow = 0;
const MAX_SKIPS = 3;

audioEngine.on('timeupdate', () => {
  if (audioEngine.currentTime > 1 && !audioEngine.paused) failuresInARow = 0;
});
audioEngine.on('error', () => {
  const id = audioEngine.videoId;
  if (!id) return;
  // Often just a hiccup: ask once more before giving up on the song.
  if (failedId !== id) {
    failedId = id;
    usePlayer.setState({ isBuffering: true });
    window.setTimeout(() => audioEngine.videoId === id && audioEngine.retry(), 1200);
    return;
  }
  failedId = null;
  const s = usePlayer.getState();
  const track = currentTrack(s);
  const wanted = s.isPlaying;
  usePlayer.setState({ isBuffering: false, isPlaying: false, error: "This song couldn't be loaded" });
  if (isRemote() || !wanted || !track) return; // a Jam moves on with the room
  if (++failuresInARow > MAX_SKIPS) {
    useUi.getState().showToast("Songs aren't loading right now. Try again in a moment.");
    return;
  }
  useUi.getState().showToast(`“${track.title}” isn't available, playing the next one`);
  s.next();
});
