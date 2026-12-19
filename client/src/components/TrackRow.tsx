import { useDownloads } from '../stores/downloadStore.ts';
import { memo } from 'react';
import { motion } from 'motion/react';
import { EASE_IN, listItem, spring } from '../lib/motion.ts';
import { sameTrack, type Track } from '@hush/shared';
import { formatTime } from '../lib/format.ts';
import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { Artwork } from './Artwork.tsx';
import { ClipButton } from './ClipButton.tsx';
import { CloseIcon, MoreIcon, DownloadedIcon } from './icons.tsx';
import { NowPlayingBars } from './NowPlayingBars.tsx';

export { listItem };

interface Props {
  track: Track;
  onPlay: () => void;
  subtitle?: string;
  /** Shows a remove button (history). The row then leaves with a short slide and the rows below close the gap. */
  onRemove?: () => void;
  /** Shows a button that plays a short clip of the song. */
  clip?: boolean;
}

export const TrackRow = memo(function TrackRow({ track, onPlay, subtitle, onRemove, clip }: Props) {
  const saved = useDownloads((s) => !!track.videoId && s.saved.has(track.videoId));
  const isCurrent = usePlayer((s) => {
    const cur = currentTrack(s);
    return cur !== null && sameTrack(cur, track);
  });
  const isPlaying = usePlayer((s) => s.isPlaying);
  const openSheet = useUi((s) => s.openTrackSheet);

  return (
    <motion.li
      variants={listItem}
      layout={onRemove ? 'position' : undefined}
      exit={onRemove ? { opacity: 0, x: -14, transition: { duration: 0.18, ease: EASE_IN } } : undefined}
      transition={onRemove ? spring : undefined}
      className="group flex items-center gap-1 rounded-[12px]"
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] px-1 py-2 text-left transition-colors active:bg-card lg:px-2 lg:hover:bg-white/[0.045]"
      >
        <span className="relative shrink-0">
          <Artwork url={track.thumbnailUrl} size={120} className="h-12 w-12" rounded="rounded-[10px]" />
          {/* Desktop hover: the cover dims and a play glyph fades in, so the row reads as playable. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden place-items-center rounded-[10px] bg-black/50 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 lg:grid"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>
          </span>
        </span>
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
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${track.title} from history`}
          title="Remove from history"
          onClick={onRemove}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-faint transition-[color,opacity] duration-200 hover:text-text active:bg-card lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
        >
          <CloseIcon size={18} />
        </button>
      )}
      {clip && <ClipButton track={track} />}
      <button
        type="button"
        aria-label={`More options for ${track.title}`}
        onClick={() => openSheet(track)}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition-[color,background-color] duration-200 hover:bg-white/[0.06] hover:text-text active:bg-card"
      >
        <MoreIcon size={20} />
      </button>
    </motion.li>
  );
});
