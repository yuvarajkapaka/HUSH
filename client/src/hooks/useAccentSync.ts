import { useEffect } from 'react';
import { FastAverageColor } from 'fast-average-color';
import { imgUrl } from '../api/client.ts';
import { toAccent } from '../lib/color.ts';
import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { useUi } from '../stores/uiStore.ts';

const fac = new FastAverageColor();

/** Samples the current album art and publishes it as the app's accent colour. */
export function useAccentSync(): void {
  const thumb = usePlayer((s) => currentTrack(s)?.thumbnailUrl ?? null);
  useEffect(() => {
    if (!thumb) return;
    let cancelled = false;
    fac
      .getColorAsync(imgUrl(thumb, 64), { algorithm: 'dominant', ignoredColor: [[0, 0, 0, 255, 30], [255, 255, 255, 255, 30]] })
      .then((c) => {
        if (cancelled) return;
        const [r = 157, g = 140, b = 255] = c.value;
        const accent = toAccent(r, g, b);
        document.documentElement.style.setProperty('--accent', accent);
        useUi.getState().setAccent(accent);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [thumb]);
}
