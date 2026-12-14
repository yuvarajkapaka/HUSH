import { useEffect } from 'react';
import { motion, useReducedMotion, useTransform } from 'motion/react';
import { beat, startLevels } from '../audio/levels.ts';
import { usePlayer } from '../stores/playerStore.ts';

/**
 * A slow, living backdrop tinted by the album art: three soft colour fields drifting on long,
 * out-of-step loops (24–38 s, so the pattern never visibly repeats), plus a glow that breathes
 * with the bass while music plays.
 *
 * Cheap by design: radial gradients (no blur filter) moved only with transform, so it runs on the
 * compositor. Reduced motion: the fields stay still and the bass glow is off.
 */
const FIELDS = [
  { mix: 'var(--accent-smooth)', size: '78vmax', at: ['-18%', '-22%'], x: ['0vw', '9vw', '-4vw', '0vw'], y: ['0vh', '6vh', '12vh', '0vh'], s: [1, 1.12, 0.96, 1], dur: 26 },
  { mix: 'color-mix(in oklch, var(--accent-smooth) 55%, #4f46e5)', size: '70vmax', at: ['48%', '-30%'], x: ['0vw', '-10vw', '-3vw', '0vw'], y: ['0vh', '10vh', '-4vh', '0vh'], s: [1, 0.94, 1.1, 1], dur: 32 },
  { mix: 'color-mix(in oklch, var(--accent-smooth) 60%, #ec4899)', size: '64vmax', at: ['12%', '52%'], x: ['0vw', '7vw', '12vw', '0vw'], y: ['0vh', '-8vh', '-2vh', '0vh'], s: [1, 1.08, 1.02, 1], dur: 38 },
] as const;

interface Props {
  /** How strongly the colours show: `soft` behind the app, `vivid` behind Now Playing. */
  intensity?: 'soft' | 'vivid';
  /** Glow with the bass (costs a little battery; desktop shell and Now Playing). */
  reactive?: boolean;
  className?: string;
  /** Use this colour instead of the album accent (e.g. the colour picked during sign-up). */
  tint?: string;
}

export function AmbientBackground({ intensity = 'soft', reactive = false, className = 'fixed inset-0', tint }: Props) {
  const reduced = useReducedMotion();
  const playing = usePlayer((s) => s.isPlaying);
  const glow = useTransform(beat, [0, 1], [0, intensity === 'vivid' ? 0.5 : 0.28]);
  const listen = reactive && playing && !reduced;

  useEffect(() => (listen ? startLevels() : undefined), [listen]);

  const alpha = intensity === 'vivid' ? 46 : 22;
  return (
    <div aria-hidden="true" className={`ambient pointer-events-none -z-10 overflow-hidden ${className}`} style={tint ? ({ '--accent': tint } as React.CSSProperties) : undefined}>
      {FIELDS.map((f, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full will-change-transform"
          style={{
            width: f.size,
            height: f.size,
            left: f.at[0],
            top: f.at[1],
            background: `radial-gradient(closest-side, color-mix(in oklch, ${f.mix} ${alpha}%, transparent), transparent)`,
          }}
          animate={reduced ? undefined : { x: [...f.x], y: [...f.y], scale: [...f.s] }}
          transition={{ duration: f.dur, repeat: Infinity, ease: 'easeInOut', times: [0, 0.35, 0.7, 1] }}
        />
      ))}
      {reactive && (
        <motion.div
          className="absolute inset-x-0 top-0 h-[70vh]"
          style={{
            opacity: listen ? glow : 0,
            background: 'radial-gradient(60% 70% at 50% 0%, color-mix(in oklch, var(--accent-smooth) 70%, transparent), transparent 70%)',
          }}
        />
      )}
      {/* Keeps text readable over the colour. */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/30 to-bg/80" />
    </div>
  );
}
