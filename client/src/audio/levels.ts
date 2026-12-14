import { motionValue } from 'motion/react';
import { audioEngine } from './audioEngine.ts';

/** Number of bars the visualiser draws; also the size of `bands`. */
export const BAND_COUNT = 36;

/** 0..1 per band, smoothed. Read every frame by the visualiser (no React re-renders). */
export const bands = new Float32Array(BAND_COUNT);

/** Smoothed low-frequency energy above its running average: 0 = calm, 1 = a strong kick. */
export const beat = motionValue(0);

let users = 0;
let raf = 0;
let freq: Uint8Array<ArrayBuffer> | null = null;
let bassAvg = 0;
let idlePhase = 0;

function frame() {
  raf = requestAnimationFrame(frame);
  const analyser = audioEngine.getAnalyser();
  const playing = !audioEngine.paused;

  if (analyser && playing) {
    if (!freq || freq.length !== analyser.frequencyBinCount) freq = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freq);
    const bins = freq.length;
    // Log-spaced bands so the bass doesn't take over half the bars.
    for (let i = 0; i < BAND_COUNT; i++) {
      const lo = Math.floor(Math.pow(bins * 0.75, i / BAND_COUNT));
      const hi = Math.max(lo + 1, Math.floor(Math.pow(bins * 0.75, (i + 1) / BAND_COUNT)));
      let sum = 0;
      for (let j = lo; j < hi; j++) sum += freq[j] ?? 0;
      const v = sum / (hi - lo) / 255;
      bands[i] = (bands[i] ?? 0) * 0.55 + v * 0.45;
    }
    let bass = 0;
    for (let j = 1; j < 6; j++) bass += freq[j] ?? 0;
    bass /= 5 * 255;
    bassAvg = bassAvg * 0.96 + bass * 0.04;
    const kick = Math.max(0, bass - bassAvg * 1.02) * 4;
    beat.set(beat.get() * 0.82 + Math.min(1, kick) * 0.18);
  } else if (playing) {
    // No analyser (iOS keeps audio outside Web Audio): a calm, breathing stand-in.
    idlePhase += 0.03;
    for (let i = 0; i < BAND_COUNT; i++) {
      const target = 0.18 + 0.14 * Math.sin(idlePhase + i * 0.45) * Math.sin(idlePhase * 0.7 + i * 0.13);
      bands[i] = (bands[i] ?? 0) * 0.9 + target * 0.1;
    }
    beat.set(beat.get() * 0.9);
  } else {
    for (let i = 0; i < BAND_COUNT; i++) bands[i] = (bands[i] ?? 0) * 0.9;
    beat.set(beat.get() * 0.85);
  }
}

/** Starts the shared loop while at least one consumer is mounted. */
export function startLevels(): () => void {
  users++;
  if (users === 1) raf = requestAnimationFrame(frame);
  return () => {
    users--;
    if (users === 0) cancelAnimationFrame(raf);
  };
}
