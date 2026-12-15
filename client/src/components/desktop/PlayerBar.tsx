import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_IN, EASE_OUT } from '../../lib/motion.ts';
import { currentTrack, usePlayer } from '../../stores/playerStore.ts';
import { useVolume } from '../../stores/volumeStore.ts';
import { Artwork } from '../Artwork.tsx';
import { BottomSheet } from '../BottomSheet.tsx';
import { EqSheet } from '../EqSheet.tsx';
import {
  LyricsIcon,
  MuteIcon,
  NextIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  SlidersIcon,
  VolumeIcon,
} from '../icons.tsx';
import { LikeButton } from '../LikeButton.tsx';
import { PlayPauseButton } from '../PlayPauseButton.tsx';
import { QueueList } from '../QueueList.tsx';
import { Scrubber } from '../Scrubber.tsx';

/** Desktop player: what's playing on the left, transport in the middle, volume and panels on the right. */
export function PlayerBar() {
  const track = usePlayer(currentTrack);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const isBuffering = usePlayer((s) => s.isBuffering);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const queueOpen = usePlayer((s) => s.queueOpen);
  const npOpen = usePlayer((s) => s.nowPlayingOpen);
  const p = usePlayer.getState();
  const [eqOpen, setEqOpen] = useState(false);

  return (
    <>
    <AnimatePresence initial={false}>
    {track && (
    <motion.footer
      key="bar"
      // Hidden until the first song; then it rises into place. A `transform` string (not `y`) lets
      // Motion hand this to the compositor, so it still glides while the new song is loading.
      initial={{ transform: 'translateY(100%)', opacity: 0 }}
      animate={{ transform: 'translateY(0%)', opacity: 1, transition: { duration: 0.42, ease: EASE_OUT } }}
      exit={{ transform: 'translateY(100%)', opacity: 0, transition: { duration: 0.24, ease: EASE_IN } }}
      className="relative z-30 grid h-[88px] shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,600px)_minmax(0,1fr)] items-center gap-6 border-t border-white/[0.06] bg-bg/70 px-4 backdrop-blur-2xl"
      aria-label="Player"
    >
        {/* A faint wash of the song's colour from the cover side, and a hairline of it along the top edge. */}
        <div
          aria-hidden="true"
          className="ambient pointer-events-none absolute inset-0 -z-10"
          style={{ background: 'radial-gradient(40% 140% at 0% 100%, color-mix(in oklch, var(--accent-smooth) 16%, transparent), transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="ambient pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{ background: 'linear-gradient(90deg, transparent, color-mix(in oklch, var(--accent-smooth) 45%, transparent), transparent)' }}
        />
        <>
          <div className="flex min-w-0 items-center gap-3.5">
            <button type="button" onClick={() => p.setNowPlayingOpen(true)} aria-label="Open now playing" className="press h-14 w-14 shrink-0">
              {!npOpen && (
                <motion.div layoutId="np-art" className="h-full w-full" transition={{ duration: 0.34, ease: EASE_OUT }}>
                  <Artwork url={track.thumbnailUrl} size={120} className="h-full w-full" rounded="rounded-[10px]" />
                </motion.div>
              )}
            </button>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={track.videoId}
                className="min-w-0"
                initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -4, transition: { duration: 0.14 } }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
              >
                <button type="button" onClick={() => p.setNowPlayingOpen(true)} className="block max-w-full truncate text-left text-[15px] font-medium hover:underline">
                  {track.title}
                </button>
                <div className="truncate text-[13px] text-muted">{track.artist}</div>
              </motion.div>
            </AnimatePresence>
            <LikeButton track={track} size={22} />
          </div>

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-4">
              <BarToggle label="Shuffle" active={shuffle} onClick={p.toggleShuffle}>
                <ShuffleIcon size={19} />
              </BarToggle>
              <motion.button whileTap={{ scale: 0.88 }} type="button" aria-label="Previous" onClick={p.previous} className="grid h-9 w-9 place-items-center text-text/85 hover:text-text">
                <PrevIcon size={24} />
              </motion.button>
              <PlayPauseButton playing={isPlaying} busy={isBuffering && isPlaying} onToggle={p.togglePlay} size={42} iconSize={22} className="bg-text text-bg" />
              <motion.button whileTap={{ scale: 0.88 }} type="button" aria-label="Next" onClick={() => p.next()} className="grid h-9 w-9 place-items-center text-text/85 hover:text-text">
                <NextIcon size={24} />
              </motion.button>
              <BarToggle label={`Repeat ${repeat}`} active={repeat !== 'off'} onClick={p.cycleRepeat}>
                {repeat === 'one' ? <RepeatOneIcon size={19} /> : <RepeatIcon size={19} />}
              </BarToggle>
            </div>
            <div className="mt-1 w-full">
              <Scrubber inline />
            </div>
          </div>

          <div className="flex items-center justify-end gap-1">
            <IconButton label="Lyrics" onClick={() => p.setNowPlayingOpen(true)}>
              <LyricsIcon size={20} />
            </IconButton>
            <IconButton label="Queue" active={queueOpen} onClick={() => p.setQueueOpen(!queueOpen)}>
              <QueueIcon size={21} />
            </IconButton>
            <IconButton label="Sound and EQ" onClick={() => setEqOpen(true)}>
              <SlidersIcon size={19} />
            </IconButton>
            <Volume />
          </div>
        </>
    </motion.footer>
    )}
    </AnimatePresence>

      {/* Outside the bar: its backdrop blur would otherwise trap these full-screen panels inside it. */}
      <BottomSheet open={queueOpen && !npOpen} onClose={() => p.setQueueOpen(false)} label="Queue" maxHeight="h-[75vh]" desktopAs="panel">
        <QueueList />
      </BottomSheet>
      <EqSheet open={eqOpen} onClose={() => setEqOpen(false)} />
    </>
  );
}

function Volume() {
  const volume = useVolume((s) => s.volume);
  const muted = useVolume((s) => s.muted);
  const { setVolume, toggleMute } = useVolume.getState();
  const shown = muted ? 0 : volume;
  return (
    <div className="ml-1 flex items-center gap-2">
      <IconButton label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
        {shown === 0 ? <MuteIcon size={20} /> : <VolumeIcon size={20} />}
      </IconButton>
      <div className="group relative h-6 w-[110px]">
        <div className="absolute inset-x-0 top-1/2 h-[4px] -translate-y-1/2 overflow-hidden rounded-full bg-white/12">
          <div className="h-full origin-left rounded-full bg-text transition-colors group-hover:bg-accent" style={{ transform: `scaleX(${shown})` }} />
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={shown}
          onChange={(e) => setVolume(Number(e.target.value))}
          aria-label="Volume"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
}

function IconButton({ label, onClick, active = false, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={`grid h-9 w-9 place-items-center rounded-full transition-colors duration-200 hover:bg-white/[0.06] ${active ? 'text-accent' : 'text-muted hover:text-text'}`}
    >
      {children}
    </button>
  );
}

function BarToggle({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={`relative grid h-9 w-9 place-items-center transition-colors duration-200 ${active ? 'text-accent' : 'text-muted hover:text-text'}`}
    >
      {children}
      <span className={`absolute bottom-0 h-1 w-1 rounded-full bg-accent transition-opacity duration-200 ${active ? 'opacity-100' : 'opacity-0'}`} />
    </button>
  );
}
