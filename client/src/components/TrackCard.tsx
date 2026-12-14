import { motion } from 'motion/react';
import type { Track } from '@hush/shared';
import { Artwork } from './Artwork.tsx';
import { listItem } from './TrackRow.tsx';

export function TrackCard({ track, onPlay }: { track: Track; onPlay: () => void }) {
  return (
    <motion.li variants={listItem} className="w-36 shrink-0 snap-start lg:w-auto">
      <motion.button type="button" onClick={onPlay} whileTap={{ scale: 0.97 }} className="group block w-full text-left">
        <div className="relative">
          {/* Desktop hover: the cover lifts a touch and a play button comes up from below. */}
          <div className="transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1">
            <Artwork url={track.thumbnailUrl} size={300} className="aspect-square w-full shadow-[0_10px_30px_rgba(0,0,0,0.25)]" rounded="rounded-[16px]" />
          </div>
          <span className="pointer-events-none absolute right-2.5 bottom-2.5 hidden h-11 w-11 translate-y-2 place-items-center rounded-full bg-text text-bg opacity-0 shadow-lg transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0 group-hover:opacity-100 lg:grid">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
          </span>
        </div>
        <div className="mt-2.5 truncate text-[14px] font-medium">{track.title}</div>
        <div className="truncate text-[13px] text-muted">{track.artist}</div>
      </motion.button>
    </motion.li>
  );
}
