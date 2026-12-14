import { spring } from '../lib/motion.ts';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import type { Track } from '@hush/shared';
import { usePlayer } from '../stores/playerStore.ts';
import { staggerList } from '../screens/SearchScreen.tsx';
import { DownloadButton } from './DownloadButton.tsx';
import { ChevronLeftIcon, ShuffleIcon } from './icons.tsx';
import { PlayPauseButton } from './PlayPauseButton.tsx';
import { TrackListSkeleton } from './Skeleton.tsx';
import { TrackRow } from './TrackRow.tsx';

interface Props {
  title: string;
  subtitle: string;
  cover: ReactNode;
  tracks: Track[] | null;
  empty: ReactNode;
  actions?: ReactNode;
  /** Replaces the default track list (e.g. an editable list). */
  children?: ReactNode;
  /** Show the "download for offline" button. */
  downloadable?: boolean;
}

/** Shared layout for Liked songs, playlists and albums. */
export function TrackListPage({ title, subtitle, cover, tracks, empty, actions, children, downloadable = true }: Props) {
  const navigate = useNavigate();
  const playTracks = usePlayer((s) => s.playTracks);

  return (
    <div className="pt-[max(env(safe-area-inset-top),12px)]">
      <div className="flex items-center justify-between px-3">
        <button type="button" aria-label="Back" onClick={() => navigate(-1)} className="grid h-11 w-11 place-items-center">
          <ChevronLeftIcon size={26} />
        </button>
        <div className="flex items-center">{actions}</div>
      </div>

      <motion.header
        className="flex flex-col items-center px-8 pt-2 text-center lg:flex-row lg:items-end lg:gap-8 lg:px-5 lg:text-left"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring}
      >
        <div className="w-48 shrink-0 shadow-[0_20px_50px_rgba(0,0,0,0.45)] lg:w-56">{cover}</div>
        <div className="min-w-0 lg:pb-2">
          <h1 className="mt-5 text-[24px] leading-tight font-semibold lg:mt-0 lg:text-[44px]">{title}</h1>
          <p className="mt-1 text-[14px] text-muted lg:text-[15px]">{subtitle}</p>
        </div>
      </motion.header>

      {tracks && tracks.length > 0 && (
        <div className="mt-5 flex items-center justify-center gap-4 lg:mt-7 lg:justify-start lg:px-5">
          {downloadable && <DownloadButton tracks={tracks} />}
          <button
            type="button"
            aria-label="Shuffle play"
            onClick={() => playTracks(tracks, 0, { shuffle: true })}
            className="grid h-12 w-12 place-items-center rounded-full bg-card text-text"
          >
            <ShuffleIcon size={20} />
          </button>
          <PlayPauseButton playing={false} onToggle={() => playTracks(tracks, 0)} size={56} iconSize={26} className="bg-text text-bg" />
        </div>
      )}

      <div className="mt-5 px-4">
        {tracks === null ? (
          <TrackListSkeleton />
        ) : tracks.length === 0 ? (
          empty
        ) : (
          (children ?? (
            <motion.ul variants={staggerList} initial="hidden" animate="show">
              {tracks.map((t, i) => (
                <TrackRow key={`${t.videoId}-${i}`} track={t} onPlay={() => playTracks(tracks, i)} />
              ))}
            </motion.ul>
          ))
        )}
      </div>
    </div>
  );
}
