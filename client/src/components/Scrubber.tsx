import { useEffect, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'motion/react';
import { audioEngine } from '../audio/audioEngine.ts';
import { formatTime } from '../lib/format.ts';
import { usePlayer } from '../stores/playerStore.ts';

/** Seek bar whose fill follows the audio every frame (via a motion value, no re-renders). */
export function Scrubber({ inline = false }: { inline?: boolean } = {}) {
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const seek = usePlayer((s) => s.seek);
  const [dragging, setDragging] = useState<number | null>(null);
  const progress = useMotionValue(0);
  const scaleX = useTransform(progress, (p) => Math.min(1, Math.max(0, p)));
  // The thumb rides the same motion value: a percentage left offset, still no re-renders.
  const thumbLeft = useTransform(scaleX, (p) => `${p * 100}%`);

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
  const elapsed = formatTime(shown);
  const left = `-${formatTime(Math.max(0, duration - shown))}`;
  return (
    <div className={inline ? 'flex w-full items-center gap-3 text-[12px] tabular-nums text-muted' : 'w-full'}>
      {inline && <span className="w-10 text-right">{elapsed}</span>}
      <div className={`group relative h-6 ${inline ? 'flex-1' : ''}`}>
        {/* Hover or drag: the track thickens a touch, the fill takes the song's colour with a soft glow, and a thumb appears. */}
        <div
          className={`absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-white/12 transition-[height] duration-200 ${dragging !== null ? 'h-[6px]' : 'h-[4px] group-hover:h-[6px]'}`}
        >
          <motion.div
            className={`h-full origin-left rounded-full transition-colors duration-200 ${dragging !== null ? 'bg-accent' : 'bg-text group-hover:bg-accent'}`}
            style={{ scaleX }}
          />
        </div>
        <motion.span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text shadow-[0_0_0_4px_color-mix(in_oklch,var(--accent)_35%,transparent),0_2px_8px_rgba(0,0,0,0.4)] transition-[opacity,scale] duration-200 ${
            dragging !== null ? 'scale-100 opacity-100' : 'scale-50 opacity-0 group-hover:scale-100 group-hover:opacity-100'
          }`}
          style={{ left: thumbLeft }}
        />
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
      {inline ? (
        <span className="w-10">{left}</span>
      ) : (
        <div className="mt-1 flex justify-between text-[12px] tabular-nums text-muted">
          <span>{elapsed}</span>
          <span>{left}</span>
        </div>
      )}
    </div>
  );
}
