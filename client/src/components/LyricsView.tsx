import { spring } from '../lib/motion.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { LyricLine, Track } from '@hush/shared';
import { audioEngine } from '../audio/audioEngine.ts';
import { useLyrics } from '../hooks/useLyrics.ts';
import { usePlayer } from '../stores/playerStore.ts';

/** Synced lyrics: the current line lights up and stays centred; tap a line to jump there. `fallback` fills the space when there are none. */
export function LyricsView({ track, fallback }: { track: Track; fallback?: ReactNode }) {
  const { status, lyrics } = useLyrics(track);

  if (status === 'loading') {
    return (
      <div className="space-y-4 px-2 py-6" aria-label="Loading lyrics">
        {[70, 55, 80, 45, 65].map((w, i) => (
          <div key={i} className="skeleton h-5 rounded-full" style={{ width: `${w}%` }} />
        ))}
      </div>
    );
  }
  if (!lyrics || (!lyrics.synced?.length && !lyrics.plain)) {
    if (fallback) return fallback;
    return (
      <div className="grid h-full place-items-center text-center text-[15px] text-muted">
        {lyrics?.instrumental ? 'Instrumental — just listen.' : 'No lyrics found for this song.'}
      </div>
    );
  }
  if (lyrics.synced?.length) return <SyncedLyrics lines={lyrics.synced} />;
  return <p className="no-scrollbar h-full overflow-y-auto px-2 py-4 text-[18px] leading-relaxed whitespace-pre-line text-text/85">{lyrics.plain}</p>;
}

function SyncedLyrics({ lines }: { lines: LyricLine[] }) {
  const [active, setActive] = useState(-1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const reduced = useReducedMotion();
  const seek = usePlayer((s) => s.seek);

  // Track the current line every frame, but only re-render when it changes.
  useEffect(() => {
    let raf = 0;
    let last = -2;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const ms = audioEngine.currentTime * 1000 + 150; // show slightly early, like a karaoke cue
      let i = -1;
      for (let j = 0; j < lines.length; j++) {
        if ((lines[j]?.timeMs ?? 0) <= ms) i = j;
        else break;
      }
      if (i !== last) {
        last = i;
        setActive(i);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines]);

  useEffect(() => {
    refs.current[active]?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }, [active, reduced]);

  return (
    <div className="no-scrollbar h-full overflow-y-auto px-2 py-[35%] [mask-image:linear-gradient(transparent,black_18%,black_82%,transparent)]">
      {lines.map((l, i) => (
        <motion.button
          key={`${l.timeMs}-${i}`}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          onClick={() => seek(l.timeMs / 1000)}
          // Sung lines recede further than the ones still coming, so your eye finds the place.
          animate={{ opacity: i === active ? 1 : i < active ? 0.22 : 0.42, scale: i === active && !reduced ? 1.03 : 1 }}
          transition={spring}
          className="block w-full origin-left py-1.5 text-left font-display text-[22px] leading-snug font-semibold"
        >
          {l.text || '♪'}
        </motion.button>
      ))}
    </div>
  );
}
