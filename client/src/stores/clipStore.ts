import { create } from 'zustand';
import { trackKey, type Track } from '@hush/shared';
import { streamUrl } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { isRemote } from './playerStore.ts';
import { useUi } from './uiStore.ts';

const CLIP_SEC = 30;
/** Roughly where the first chorus lands in most songs. */
const START_AT = 0.3;
const FADE_IN_SEC = 0.6;
const FADE_OUT_SEC = 1.2;

interface ClipState {
  /** trackKey of the song being previewed. */
  key: string | null;
  status: 'loading' | 'playing';
  /** 0–1 through the clip. */
  progress: number;
  /** Starts a clip of this song, or stops it if it's the one playing. */
  toggle(track: Track): void;
  stop(): void;
}

/**
 * Short song clips, to hear a song before playing it. They use their own audio element, so the queue,
 * history and position of what's playing are untouched: the music pauses once the clip is ready
 * (not while it loads) and carries on afterwards. In a Jam the room can't be paused for one person,
 * so it's only silenced here.
 */
export const useClip = create<ClipState>()((set, get) => {
  const el = new Audio();
  el.preload = 'auto';
  let token = 0;
  /** Where the clip began, once it's audible. */
  let from: number | null = null;
  /** The song we paused, to resume afterwards. */
  let paused: string | null = null;
  let fader: ReturnType<typeof setInterval> | undefined;

  const end = (resume: boolean) => {
    token++;
    from = null;
    clearInterval(fader);
    if (el.src) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    set({ key: null, status: 'loading', progress: 0 });
    audioEngine.el.muted = false;
    const id = paused;
    paused = null;
    if (resume && id && id === audioEngine.videoId && audioEngine.paused && !isRemote()) void audioEngine.play().catch(() => {});
  };

  const fail = () => {
    end(true);
    useUi.getState().showToast("Couldn't play a clip of that song");
  };

  const hushMusic = () => {
    if (isRemote()) audioEngine.el.muted = true;
    else if (!audioEngine.paused) {
      paused = audioEngine.videoId;
      audioEngine.pause();
    }
  };

  /** Follows the volume slider, easing in and out at the ends of the clip. */
  const fade = () => {
    if (from === null) return;
    const t = el.currentTime - from;
    if (t >= CLIP_SEC) return end(true);
    const level = Math.min(1, t / FADE_IN_SEC, (CLIP_SEC - t) / FADE_OUT_SEC);
    el.volume = audioEngine.el.volume * Math.max(0, level);
  };

  el.addEventListener('playing', () => {
    if (!get().key) return;
    if (from === null) {
      from = el.currentTime;
      hushMusic();
      fader = setInterval(fade, 50);
    }
    set({ status: 'playing' });
  });
  el.addEventListener('waiting', () => get().key && set({ status: 'loading' }));
  el.addEventListener('timeupdate', () => {
    if (from !== null) set({ progress: Math.min(1, (el.currentTime - from) / CLIP_SEC) });
  });
  el.addEventListener('ended', () => end(true));
  el.addEventListener('error', () => get().key && el.src && fail());

  // Real playback always wins: pressing play anywhere ends the clip. (In a Jam the room's own starts don't count.)
  audioEngine.on('play', () => {
    if (get().key && !isRemote()) end(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && get().key) end(true);
  });

  return {
    key: null,
    status: 'loading',
    progress: 0,

    toggle(track) {
      const key = trackKey(track);
      if (get().key === key) return end(true);
      // Straight from one clip to the next: the music stays paused in between.
      const mine = ++token;
      from = null;
      clearInterval(fader);
      el.pause();
      set({ key, status: 'loading', progress: 0 });
      const play = (t: Track) => {
        if (mine !== token) return;
        const at = Math.max(0, Math.floor(Math.min(t.durationSec * START_AT, t.durationSec - CLIP_SEC)));
        el.volume = 0;
        // The #t= start lets the browser fetch from there instead of playing the intro first.
        el.src = `${streamUrl(t.videoId, audioEngine.format)}#t=${at}`;
        el.play().catch((e: unknown) => {
          // AbortError: stopped or replaced meanwhile. Load errors also fire 'error', which handles them.
          if (mine === token && e instanceof DOMException && e.name === 'NotAllowedError') fail();
        });
      };
      // Synchronous when possible: iOS only allows sound started directly by the tap.
      if (track.videoId) play(track);
      else ensureResolved(track).then(play, () => mine === token && fail());
    },

    stop: () => {
      if (get().key) end(true);
    },
  };
});
