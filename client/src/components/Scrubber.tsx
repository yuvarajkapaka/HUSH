import { useEffect, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'motion/react';
import { audioEngine } from '../audio/audioEngine.ts';
import { formatTime } from '../lib/format.ts';
import { usePlayer } from '../stores/playerStore.ts';

/** Seek bar whose fill follows the audio every frame (via a motion value, no re-renders). */
export function Scrubber() {
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const seek = usePlayer((s) => s.seek);
  const [dragging, setDragging] = useState<number | null>(null);
  const progress = useMotionValue(0);
  const scaleX = useTransform(progress, (p) => Math.min(1, Math.max(0, p)));

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (dragging === null && duration) progress.set(audioEngine.currentTime / duration);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging, duration, progress]);

  useEffect(() => {
    if (dragging !== null && duration) progress.set(dragging / duration);
  }, [dragging, duration, progress]);

  const commit = () => {
    if (dragging === null) return;
    seek(dragging);
    setDragging(null);
  };

  const shown = dragging ?? position;
  return (
    <div className="w-full">
      <div className="group relative h-6">
        <div className="absolute inset-x-0 top-1/2 h-[4px] -translate-y-1/2 overflow-hidden rounded-full bg-white/12">
          <motion.div className="h-full origin-left rounded-full bg-text" style={{ scaleX }} />
        </div>
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(shown, duration || 1)}
          aria-label="Seek"
          aria-valuetext={`${formatTime(shown)} of ${formatTime(duration)}`}
          onChange={(e) => setDragging(Number(e.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="mt-1 flex justify-between text-[12px] tabular-nums text-muted">
        <span>{formatTime(shown)}</span>
        <span>-{formatTime(Math.max(0, duration - shown))}</span>
      </div>
    </div>
  );
}
