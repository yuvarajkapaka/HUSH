import { motion } from 'motion/react';
import type { Track } from '@hush/shared';
import { Artwork } from './Artwork.tsx';
import { listItem } from './TrackRow.tsx';

export function TrackCard({ track, onPlay }: { track: Track; onPlay: () => void }) {
  return (
    <motion.li variants={listItem} className="w-36 shrink-0 snap-start">
      <motion.button type="button" onClick={onPlay} whileTap={{ scale: 0.97 }} className="block w-full text-left">
        <Artwork url={track.thumbnailUrl} size={300} className="aspect-square w-full" rounded="rounded-[16px]" />
        <div className="mt-2.5 truncate text-[14px] font-medium">{track.title}</div>
        <div className="truncate text-[13px] text-muted">{track.artist}</div>
      </motion.button>
    </motion.li>
  );
}
