import { AnimatePresence, motion } from 'motion/react';
import { EASE_IN, spring } from '../lib/motion.ts';
import { useUi } from '../stores/uiStore.ts';

export function Toast() {
  const toast = useUi((s) => s.toast);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),14px)] z-[70] flex justify-center px-4" aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -12, scale: 0.96, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transition: spring }}
            exit={{ opacity: 0, y: -6, scale: 0.98, filter: 'blur(2px)', transition: { duration: 0.16, ease: EASE_IN } }}
            className="rounded-full bg-text px-4 py-2 text-[14px] font-medium text-bg shadow-lg"
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
