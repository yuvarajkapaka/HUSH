import { AnimatePresence, motion } from 'motion/react';
import { materialize } from '../lib/motion.ts';
import { isRemote, usePlayer } from '../stores/playerStore.ts';
import { Artwork } from './Artwork.tsx';
import { QueueIcon } from './icons.tsx';

/** A look at the next song, under the player controls. Opens the queue; "Similar" opens its suggestions. */
export function UpNextPeek({ className = '' }: { className?: string }) {
  const next = usePlayer((s) => s.queue[s.index + 1] ?? (s.repeat === 'all' ? s.queue[0] : undefined));
  const repeatOne = usePlayer((s) => s.repeat === 'one');
  const { setQueueOpen } = usePlayer.getState();

  return (
    <div className={`flex items-center gap-1 rounded-[16px] bg-white/[0.06] p-1.5 ${className}`}>
      <button
        type="button"
        aria-label={next ? `Up next: ${next.track.title} by ${next.track.artist}. Open queue` : 'Open queue'}
        onClick={() => setQueueOpen(true, 'queue')}
        className="press min-w-0 flex-1 rounded-[11px] text-left"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={next?.uid ?? 'none'} variants={materialize} initial="hidden" animate="show" exit="exit" className="flex items-center gap-3">
            {next ? (
              <Artwork url={next.track.thumbnailUrl} size={120} className="h-10 w-10 shrink-0" rounded="rounded-[10px]" />
            ) : (
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-white/[0.06] text-muted">
                <QueueIcon size={20} />
              </span>
            )}
            <span className="min-w-0">
              <span className="block text-[12px] text-muted">{repeatOne ? 'On repeat, then' : 'Up next'}</span>
              <span className="block truncate text-[14px] font-medium">
                {next ? (
                  <>
                    {next.track.title}
                    <span className="font-normal text-muted"> · {next.track.artist}</span>
                  </>
                ) : isRemote() ? (
                  'Nothing queued yet'
                ) : (
                  'Similar songs'
                )}
              </span>
            </span>
          </motion.span>
        </AnimatePresence>
      </button>
      <button
        type="button"
        onClick={() => setQueueOpen(true, 'similar')}
        className="h-10 shrink-0 rounded-[11px] px-3 text-[13px] font-medium text-text transition-colors hover:bg-white/[0.06]"
      >
        Similar
      </button>
    </div>
  );
}
