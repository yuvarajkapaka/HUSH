import { create } from 'zustand';
import { audioEngine } from '../audio/audioEngine.ts';
import { useUi } from './uiStore.ts';

const FADE_S = 8;

interface SleepState {
  /** When the music stops (ms since epoch), for a timed sleep. */
  endsAt: number | null;
  /** Stop when the current song ends instead of at a time. */
  endOfSong: boolean;
  start(minutes: number): void;
  stopAtEndOfSong(): void;
  cancel(): void;
}

let timer: ReturnType<typeof setTimeout> | null = null;

const clear = () => {
  if (timer) clearTimeout(timer);
  timer = null;
};

/** A sleep timer for this device only (in a Jam it never pauses anyone else). */
export const useSleep = create<SleepState>()((set) => ({
  endsAt: null,
  endOfSong: false,

  start(minutes) {
    clear();
    const ms = minutes * 60_000;
    set({ endsAt: Date.now() + ms, endOfSong: false });
    // Start fading a few seconds early so the music ends exactly on time.
    timer = setTimeout(
      () => {
        void audioEngine.fadeOutAndPause(FADE_S).then(() => {
          set({ endsAt: null });
          useUi.getState().showToast('Sleep timer: music paused. Good night.');
        });
      },
      Math.max(0, ms - FADE_S * 1000),
    );
  },

  stopAtEndOfSong() {
    clear();
    set({ endsAt: null, endOfSong: true });
  },

  cancel() {
    clear();
    set({ endsAt: null, endOfSong: false });
  },
}));

/** Called when a song ends: true means "don't play the next one". */
export function consumeEndOfSong(): boolean {
  if (!useSleep.getState().endOfSong) return false;
  useSleep.setState({ endOfSong: false });
  useUi.getState().showToast('Sleep timer: stopped after this song. Good night.');
  return true;
}
