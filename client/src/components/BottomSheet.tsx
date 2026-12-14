import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import { EASE_DRAWER, EASE_IN } from '../lib/motion.ts';

interface Props {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label: string;
  /** Tailwind max-height class for the panel. */
  maxHeight?: string;
}


export function BottomSheet({ open, onClose, children, label, maxHeight = 'max-h-[80vh]' }: Props) {
  // Only the handle drags the sheet, so lists inside can scroll and reorder freely.
  const controls = useDragControls();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 500) onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]">
          <motion.div
            className="absolute inset-0 bg-black/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.3, ease: EASE_DRAWER } }}
            exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE_IN } }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={`absolute inset-x-0 bottom-0 mx-auto flex max-w-[560px] flex-col rounded-t-[24px] bg-card pb-[calc(var(--safe-bottom)+12px)] ${maxHeight}`}
            // iOS sheet curve on the way up; a quicker ease-in on the way down (you're already moving on).
            initial={{ y: '100%' }}
            animate={{ y: 0, transition: { duration: 0.42, ease: EASE_DRAWER } }}
            exit={{ y: '100%', transition: { duration: 0.24, ease: EASE_IN } }}
            drag="y"
            dragListener={false}
            dragControls={controls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={onDragEnd}
          >
            <div className="flex touch-none justify-center pt-2.5 pb-3" onPointerDown={(e) => controls.start(e)}>
              <span className="h-1 w-9 rounded-full bg-white/15" />
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
