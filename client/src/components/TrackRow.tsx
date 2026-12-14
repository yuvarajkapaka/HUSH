import { useDownloads } from '../stores/downloadStore.ts';
import { memo } from 'react';
import { motion, type Variants } from 'motion/react';
import { sameTrack, type Track } from '@hush/shared';
import { formatTime } from '../lib/format.ts';
import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { Artwork } from './Artwork.tsx';
import { MoreIcon, DownloadedIcon } from './icons.tsx';
import { NowPlayingBars } from './NowPlayingBars.tsx';

export const listItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] } },
};

interface Props {
  track: Track;
  onPlay: () => void;
  subtitle?: string;
}

export const TrackRow = memo(function TrackRow({ track, onPlay, subtitle }: Props) {
  const saved = useDownloads((s) => !!track.videoId && s.saved.has(track.videoId));
  const isCurrent = usePlayer((s) => {
    const cur = currentTrack(s);
    return cur !== null && sameTrack(cur, track);
  });
  const isPlaying = usePlayer((s) => s.isPlaying);
  const openSheet = useUi((s) => s.openTrackSheet);

  return (
    <motion.li variants={listItem} className="group flex items-center gap-1 rounded-[12px]">
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] px-1 py-2 text-left transition-colors active:bg-card"
      >
        <Artwork url={track.thumbnailUrl} size={120} className="h-12 w-12 shrink-0" rounded="rounded-[10px]" />
        <div className="min-w-0 flex-1">
          <div className={`flex items-center gap-2 truncate text-[15px] ${isCurrent ? 'text-accent' : 'text-text'}`}>
            {isCurrent && <NowPlayingBars playing={isPlaying} />}
            <span className="truncate">{track.title}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-muted">
            {saved && <DownloadedIcon size={13} className="shrink-0 text-accent" aria-label="Downloaded" />}
            <span className="truncate">{subtitle ?? `${track.artist}${track.durationSec ? ` · ${formatTime(track.durationSec)}` : ''}`}</span>
          </div>
        </div>
      </button>
      <button
        type="button"
        aria-label={`More options for ${track.title}`}
        onClick={() => openSheet(track)}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition-colors active:bg-card"
      >
        <MoreIcon size={20} />
      </button>
    </motion.li>
  );
});
