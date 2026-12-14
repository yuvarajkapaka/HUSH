import { create } from 'zustand';
import { audioEngine } from '../audio/audioEngine.ts';

const KEY = 'hush:volume';

function load(): number {
  const v = Number(localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 && v <= 1 ? v : 1;
}

interface VolumeState {
  volume: number;
  muted: boolean;
  setVolume(v: number): void;
  toggleMute(): void;
}

/** Desktop volume (phones use their hardware buttons). Remembered per browser. */
export const useVolume = create<VolumeState>()((set, get) => ({
  volume: load(),
  muted: false,
  setVolume(v) {
    const volume = Math.min(1, Math.max(0, v));
    audioEngine.el.volume = volume;
    if (volume > 0) localStorage.setItem(KEY, String(volume));
    set({ volume, muted: volume === 0 });
  },
  toggleMute() {
    const muted = !get().muted;
    audioEngine.el.volume = muted ? 0 : get().volume || 1;
    set({ muted });
  },
}));

audioEngine.el.volume = useVolume.getState().volume;
