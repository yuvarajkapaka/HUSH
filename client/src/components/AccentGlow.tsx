import { AnimatePresence, motion } from 'motion/react';
import { useUi } from '../stores/uiStore.ts';

/** Soft blurred glow in the album's colour; crossfades to the next colour over 600 ms. */
export function AccentGlow() {
  const accent = useUi((s) => s.accent);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <AnimatePresence initial={false}>
        <motion.div
          key={accent}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: 'easeInOut' }}
          style={{
            background: `radial-gradient(120% 70% at 50% 18%, ${accent}70 0%, ${accent}26 40%, transparent 75%)`,
          }}
        />
      </AnimatePresence>
    </div>
  );
}
