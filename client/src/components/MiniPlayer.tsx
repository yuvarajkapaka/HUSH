import { useRef } from 'react';
import { motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { EASE_OUT } from '../lib/motion.ts';
import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { Artwork } from './Artwork.tsx';
import { NextIcon } from './icons.tsx';
import { PlayPauseButton } from './PlayPauseButton.tsx';

const SWIPE_X = 70;
const SWIPE_UP = 40;

/** Sits above the tab bar. Swipe left/right to skip, swipe up (or tap) to open Now Playing. */
export function MiniPlayer() {
  const track = usePlayer(currentTrack);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const isBuffering = usePlayer((s) => s.isBuffering);
  const open = usePlayer((s) => s.nowPlayingOpen);
  const progress = usePlayer((s) => (s.duration ? s.position / s.duration : 0));
  const { togglePlay, next, previous, setNowPlayingOpen } = usePlayer.getState();
  const x = useMotionValue(0);
  const fade = useTransform(x, [-140, 0, 140], [0.4, 1, 0.4]);
  const dragged = useRef(false);

  if (!track) return null;

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const { offset, velocity } = info;
    // Swallow the click that follows a drag.
    setTimeout(() => {
      dragged.current = false;
    }, 0);
    if (offset.y < -SWIPE_UP || velocity.y < -500) setNowPlayingOpen(true);
    else if (offset.x < -SWIPE_X || velocity.x < -600) next();
    else if (offset.x > SWIPE_X || velocity.x > 600) previous();
  };

  return (
    <div className="px-2 pb-2">
      <motion.div
        role="button"
        tabIndex={0}
        aria-label={`Now playing: ${track.title} by ${track.artist}. Open player`}
        onClick={(e) => {
          if (dragged.current || (e.target as HTMLElement).closest('button')) return;
          setNowPlayingOpen(true);
        }}
        onDragStart={() => {
          dragged.current = true;
        }}
        onKeyDown={(e) => e.key === 'Enter' && setNowPlayingOpen(true)}
        drag
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
        dragElastic={0.45}
        dragSnapToOrigin
        onDragEnd={onDragEnd}
        style={{ x }}
        className="relative flex h-[var(--mini-h)] touch-none items-center gap-3 overflow-hidden rounded-[16px] bg-card-hi px-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.35)] select-none"
      >
        <div className="h-11 w-11 shrink-0">
          {!open && (
            <motion.div layoutId="np-art" className="h-full w-full" transition={{ duration: 0.32, ease: EASE_OUT }}>
              <Artwork url={track.thumbnailUrl} size={120} className="h-full w-full" rounded="rounded-[10px]" />
            </motion.div>
          )}
        </div>
        <motion.div style={{ opacity: fade }} className="min-w-0 flex-1">
          <motion.div
            key={track.videoId}
            initial={{ opacity: 0, x: 6, filter: 'blur(3px)' }}
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
          >
            <div className="truncate text-[14px] font-medium">{track.title}</div>
            <div className="truncate text-[12px] text-muted">{track.artist}</div>
          </motion.div>
        </motion.div>
        <PlayPauseButton playing={isPlaying} busy={isBuffering && isPlaying} onToggle={togglePlay} />
        <button
          type="button"
          aria-label="Next"
          onClick={(e) => {
            e.stopPropagation();
            next();
          }}
          className="grid h-11 w-11 place-items-center text-text"
        >
          <NextIcon size={22} />
        </button>
        <div className="absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-white/10">
          <div className="h-full origin-left bg-accent transition-transform duration-200 ease-linear" style={{ transform: `scaleX(${progress})` }} />
        </div>
      </motion.div>
    </div>
  );
}
