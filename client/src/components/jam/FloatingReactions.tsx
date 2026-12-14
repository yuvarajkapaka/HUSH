import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useJam } from '../../stores/jamStore.ts';

/** Emoji reactions drift up over every screen while you're in a Jam. */
export function FloatingReactions() {
  const reactions = useJam((s) => s.reactions);
  const reduced = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 z-[65] overflow-hidden" aria-hidden="true">
      <AnimatePresence>
        {reactions.map((r) => {
          // Spread reactions across the screen, stable per reaction.
          const seed = parseInt(r.id.replace(/-/g, '').slice(0, 6), 16) / 0xffffff;
          const left = 12 + seed * 76;
          return (
            <motion.div
              key={r.id}
              className="absolute bottom-28 flex flex-col items-center"
              style={{ left: `${left}%` }}
              initial={{ opacity: 0, y: 0, scale: 0.6 }}
              animate={reduced ? { opacity: [0, 1, 0] } : { opacity: [0, 1, 1, 0], y: -320, scale: 1, x: (seed - 0.5) * 60 }}
              transition={{ duration: reduced ? 1.2 : 2.4, ease: 'easeOut' }}
            >
              <span className="text-[34px] leading-none">{r.emoji}</span>
              <span className="mt-1 rounded-full bg-black/40 px-2 text-[11px] text-text">{r.name}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
