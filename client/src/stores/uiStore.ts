import { create } from 'zustand';
import type { Track } from '@hush/shared';

interface Toast {
  id: number;
  text: string;
}

interface UiState {
  sheetTrack: Track | null;
  toast: Toast | null;
  accent: string;
  setAccent(accent: string): void;
  openTrackSheet(track: Track): void;
  closeTrackSheet(): void;
  showToast(text: string): void;
}

let toastId = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUi = create<UiState>()((set) => ({
  sheetTrack: null,
  toast: null,
  accent: '#9d8cff',
  setAccent: (accent) => set({ accent }),
  openTrackSheet: (track) => set({ sheetTrack: track }),
  closeTrackSheet: () => set({ sheetTrack: null }),
  showToast: (text) => {
    clearTimeout(toastTimer);
    set({ toast: { id: ++toastId, text } });
    toastTimer = setTimeout(() => set({ toast: null }), 2200);
  },
}));
