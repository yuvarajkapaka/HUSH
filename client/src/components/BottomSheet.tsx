import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'motion/react';
import { useIsDesktop } from '../hooks/useIsDesktop.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { EASE_DRAWER, EASE_IN, spring } from '../lib/motion.ts';

interface Props {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label: string;
  /** Tailwind max-height class for the panel. */
  maxHeight?: string;
  /** Desktop only: a centred `dialog` (default) or a `panel` docked to the right edge, near the player's right-hand controls. */
  desktopAs?: 'dialog' | 'panel';
}


export function BottomSheet({ open, onClose, children, label, maxHeight = 'max-h-[80vh]', desktopAs = 'dialog' }: Props) {
  // Only the handle drags the sheet, so lists inside can scroll and reorder freely.
  const controls = useDragControls();
  // On a wide screen a sheet becomes a centred dialog; on a phone it slides up from the bottom.
  const desktop = useIsDesktop();
  // The docked panel stops above the player bar, which Now Playing covers.
  const overPlayer = usePlayer((s) => s.nowPlayingOpen);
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
          {desktop && desktopAs === 'panel' ? (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={label}
              // Slides in from the edge it lives on; leaves with a shorter move.
              className={`absolute top-3 right-3 ${overPlayer ? 'bottom-3' : 'bottom-[100px]'} flex w-[400px] flex-col overflow-hidden rounded-[22px] border border-white/[0.06] bg-card pt-5 pb-3 shadow-[0_30px_80px_rgba(0,0,0,0.5)]`}
              initial={{ opacity: 0, x: 28, filter: 'blur(4px)' }}
              animate={{ opacity: 1, x: 0, filter: 'blur(0px)', transition: spring }}
              exit={{ opacity: 0, x: 14, filter: 'blur(2px)', transition: { duration: 0.18, ease: EASE_IN } }}
            >
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
            </motion.div>
          ) : desktop ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={label}
                className="pointer-events-auto flex max-h-[min(80vh,760px)] w-full max-w-[480px] flex-col overflow-hidden rounded-[24px] border border-white/[0.06] bg-card pt-5 pb-3 shadow-[0_30px_80px_rgba(0,0,0,0.55)]"
                initial={{ opacity: 0, scale: 0.96, y: 10, filter: 'blur(4px)' }}
                animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)', transition: spring }}
                exit={{ opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.16, ease: EASE_IN } }}
              >
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
              </motion.div>
            </div>
          ) : (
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
          )}
        </div>
      )}
    </AnimatePresence>
  );
}
