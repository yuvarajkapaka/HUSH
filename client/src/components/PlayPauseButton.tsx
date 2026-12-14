import { motion, useReducedMotion } from 'motion/react';

/** Each half of the icon is a 4-point shape, so play ⇄ pause morphs point-for-point. */
const SHAPES = {
  play: ['M7 4.5 L12.5 8 L12.5 16 L7 19.5 Z', 'M12.5 8 L19.5 12 L19.5 12 L12.5 16 Z'],
  pause: ['M6.5 5 L10.5 5 L10.5 19 L6.5 19 Z', 'M13.5 5 L17.5 5 L17.5 19 L13.5 19 Z'],
} as const;

const spring = { type: 'spring', stiffness: 400, damping: 20 } as const;

interface Props {
  playing: boolean;
  onToggle: () => void;
  size?: number;
  iconSize?: number;
  className?: string;
  busy?: boolean;
}

export function PlayPauseButton({ playing, onToggle, size = 44, iconSize = 24, className = '', busy = false }: Props) {
  const reduced = useReducedMotion();
  const [a, b] = playing ? SHAPES.pause : SHAPES.play;
  const transition = reduced ? { duration: 0 } : spring;
  return (
    <motion.button
      type="button"
      aria-label={playing ? 'Pause' : 'Play'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      whileTap={{ scale: 0.9 }}
      transition={spring}
      style={{ width: size, height: size }}
      className={`relative grid shrink-0 place-items-center rounded-full ${className}`}
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <motion.path initial={false} animate={{ d: a }} transition={transition} strokeLinejoin="round" />
        <motion.path initial={false} animate={{ d: b }} transition={transition} strokeLinejoin="round" />
      </svg>
      {busy && (
        <span className="pointer-events-none absolute inset-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-30 motion-reduce:animate-none" />
      )}
    </motion.button>
  );
}
