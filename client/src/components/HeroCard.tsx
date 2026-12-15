import { motion } from 'motion/react';
import { sameTrack, type Track } from '@hush/shared';
import { imgUrl } from '../api/client.ts';
import { spring } from '../lib/motion.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { Artwork } from './Artwork.tsx';
import { NowPlayingBars } from './NowPlayingBars.tsx';

/**
 * "Jump back in": the last song played, big, on a wash of its own cover. Arrives once per visit
 * (materialise), so it can afford a little more presence than list rows. The backdrop is a single
 * static blurred image (no animated blur), so it costs one paint.
 */
export function HeroCard({ track, onPlay, onShuffle }: { track: Track; onPlay: () => void; onShuffle: () => void }) {
  const current = usePlayer((s) => s.queue[s.index]?.track);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const togglePlay = usePlayer((s) => s.togglePlay);
  const live = !!current && sameTrack(current, track);
  const bg = track.thumbnailUrl ? imgUrl(track.thumbnailUrl, 300) : '';

  return (
    <motion.section
      initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ ...spring, duration: 0.6 }}
      className="relative isolate mx-5 overflow-hidden rounded-[24px] border border-white/[0.06] bg-card"
    >
      {bg && (
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <img src={bg} alt="" className="h-full w-full scale-150 object-cover opacity-60 blur-3xl saturate-150" />
          <div className="absolute inset-0 bg-gradient-to-r from-bg/85 via-bg/55 to-bg/20" />
          <div className="absolute inset-0 bg-gradient-to-t from-bg/60 to-transparent" />
        </div>
      )}
      <div className="flex items-center gap-5 p-5 lg:gap-8 lg:p-8">
        <motion.button
          type="button"
          onClick={live ? togglePlay : onPlay}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={spring}
          aria-label={live && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className="shrink-0"
        >
          <Artwork url={track.thumbnailUrl} size={300} className="h-28 w-28 shadow-[0_18px_50px_rgba(0,0,0,0.45)] lg:h-44 lg:w-44" rounded="rounded-[18px]" />
        </motion.button>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.16em] text-text/60 uppercase">
            {live ? (
              <>
                <NowPlayingBars playing={isPlaying} /> {isPlaying ? 'Now playing' : 'Paused'}
              </>
            ) : (
              'Jump back in'
            )}
          </p>
          <h2 className="mt-1.5 line-clamp-2 text-[22px] leading-tight font-semibold lg:text-[34px]">{track.title}</h2>
          <p className="mt-1 truncate text-[14px] text-text/70 lg:text-[15px]">{track.artist}</p>
          <div className="mt-4 flex items-center gap-2.5 lg:mt-6">
            <button
              type="button"
              onClick={live ? togglePlay : onPlay}
              className="press inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-text pr-5 pl-4 text-[14px] font-semibold text-bg shadow-[0_8px_24px_rgba(0,0,0,0.3)] lg:h-11"
            >
              {live && isPlaying ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
              )}
              {live && isPlaying ? 'Pause' : live ? 'Resume' : 'Play'}
            </button>
            <button
              type="button"
              onClick={onShuffle}
              aria-label="Shuffle recent"
              title="Shuffle recent"
              className="press inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.06] text-[14px] font-medium whitespace-nowrap backdrop-blur-md transition-colors hover:bg-white/[0.12] sm:w-auto sm:px-4 lg:h-11"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>
              <span className="hidden sm:inline">Shuffle recent</span>
            </button>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
