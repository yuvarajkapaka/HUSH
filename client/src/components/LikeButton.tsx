import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Track } from '@hush/shared';
import { EASE_OUT } from '../lib/motion.ts';
import { isLikedIn, useLibrary } from '../stores/libraryStore.ts';
import { HeartFilledIcon, HeartIcon } from './icons.tsx';

const PARTICLES = 8;

/** Heart that pops and throws a small ring of particles when you like a song. */
export function LikeButton({ track, size = 26 }: { track: Track; size?: number }) {
  const liked = useLibrary((s) => isLikedIn(s.likedIds, track));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const reduced = useReducedMotion();
  const [burst, setBurst] = useState(0);

  return (
    <button
      type="button"
      aria-label={liked ? 'Remove from liked songs' : 'Like'}
      aria-pressed={liked}
      onClick={(e) => {
        e.stopPropagation();
        if (!liked) setBurst((b) => b + 1);
        toggleLike(track);
      }}
      className={`relative grid h-11 w-11 place-items-center rounded-full ${liked ? 'text-accent' : 'text-muted'}`}
    >
      <motion.span
        key={liked ? `on-${burst}` : 'off'}
        initial={reduced ? { opacity: 0.4 } : { scale: liked ? 0.6 : 1 }}
        animate={reduced ? { opacity: 1 } : { scale: liked ? [0.7, 1.18, 1] : 1 }}
        transition={{ duration: 0.38, ease: EASE_OUT }}
        className="grid place-items-center"
      >
        {liked ? <HeartFilledIcon size={size} /> : <HeartIcon size={size} />}
      </motion.span>
      <AnimatePresence>
        {burst > 0 && liked && !reduced && (
          <motion.span key={burst} className="pointer-events-none absolute inset-0" exit={{ opacity: 0 }}>
            {Array.from({ length: PARTICLES }, (_, i) => {
              const angle = (i / PARTICLES) * Math.PI * 2;
              return (
                <motion.span
                  key={i}
                  className="absolute top-1/2 left-1/2 -mt-[3px] -ml-[3px] h-[6px] w-[6px] rounded-full bg-accent"
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{ x: Math.cos(angle) * 22, y: Math.sin(angle) * 22, opacity: 0, scale: 0.4 }}
                  transition={{ duration: 0.42, ease: EASE_OUT }}
                />
              );
            })}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
