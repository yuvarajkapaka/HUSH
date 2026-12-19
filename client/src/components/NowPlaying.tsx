import { useState } from 'react';
import { AnimatePresence, motion, useDragControls, useReducedMotion, useTransform, type PanInfo } from 'motion/react';
import { EASE_DRAWER, EASE_IN, EASE_OUT, materialize, spring, springQuick } from '../lib/motion.ts';
import { beat } from '../audio/levels.ts';
import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { AmbientBackground } from './AmbientBackground.tsx';
import { useIsDesktop } from '../hooks/useIsDesktop.ts';
import { Artwork } from './Artwork.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { EqSheet } from './EqSheet.tsx';
import { ChevronDownIcon, MoonIcon, NextIcon, PrevIcon, QueueIcon, RepeatIcon, RepeatOneIcon, ShuffleIcon, SlidersIcon } from './icons.tsx';
import { minutesLeft, SleepSheet } from './SleepSheet.tsx';
import { useSleep } from '../stores/sleepStore.ts';
import { isRemote } from '../stores/playerStore.ts';
import { LyricsView } from './LyricsView.tsx';
import { LikeButton } from './LikeButton.tsx';
import { PlayPauseButton } from './PlayPauseButton.tsx';
import { QueueList } from './QueueList.tsx';
import { Scrubber } from './Scrubber.tsx';
import { SimilarList } from './SimilarList.tsx';
import { UpNextPeek } from './UpNextPeek.tsx';
import { Visualizer } from './Visualizer.tsx';


export function NowPlaying() {
  const track = usePlayer(currentTrack);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const isBuffering = usePlayer((s) => s.isBuffering);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const queueOpen = usePlayer((s) => s.queueOpen);
  const error = usePlayer((s) => s.error);
  const p = usePlayer.getState();
  const drag = useDragControls();
  const [view, setView] = useState<'art' | 'lyrics'>('art');
  const [eqOpen, setEqOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const sleepEndsAt = useSleep((s) => s.endsAt);
  const sleepEndOfSong = useSleep((s) => s.endOfSong);
  const sleeping = sleepEndsAt !== null || sleepEndOfSong;
  const reduced = useReducedMotion();
  const desktop = useIsDesktop();
  // A gentle 0–3.5% swell on strong bass hits.
  const artScale = useTransform(beat, [0, 1], [1, reduced ? 1 : 1.035]);

  if (!track) return null;

  const close = () => p.setNowPlayingOpen(false);
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 600) close();
  };

  const header = (
    <div
      className={`relative flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] ${desktop ? 'lg:px-8 lg:pt-6' : 'touch-none'}`}
      onPointerDown={desktop ? undefined : (e) => drag.start(e)}
    >
      <button type="button" aria-label="Close now playing" title="Close (Esc)" onClick={close} className="grid h-11 w-11 place-items-center rounded-full text-text transition-colors hover:bg-white/[0.06]">
        <ChevronDownIcon size={28} />
      </button>
      {desktop ? (
        <div className="text-center">
          <div className="text-[12px] font-semibold tracking-[0.18em] text-muted uppercase">Now playing</div>
          {track.album && <div className="max-w-[40vw] truncate text-[13px] text-text/80">{track.album}</div>}
        </div>
      ) : (
        <div className="relative flex rounded-full bg-white/[0.07] p-1" role="tablist" aria-label="View">
          {(['art', 'lyrics'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={`relative h-8 rounded-full px-4 text-[13px] font-medium transition-colors duration-200 ${view === v ? 'text-bg' : 'text-muted'}`}
            >
              {view === v && <motion.span layoutId="np-view-pill" className="absolute inset-0 rounded-full bg-text" transition={springQuick} />}
              <span className="relative">{v === 'art' ? 'Song' : 'Lyrics'}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex">
        {!isRemote() && (
          <button
            type="button"
            aria-label={sleeping ? `Sleep timer on${sleepEndsAt ? `, ${minutesLeft(sleepEndsAt)} minutes left` : ', end of song'}` : 'Sleep timer'}
            onClick={() => setSleepOpen(true)}
            className={`relative grid h-11 w-10 place-items-center rounded-full transition-colors hover:bg-white/[0.06] ${sleeping ? 'text-accent' : 'text-text'}`}
          >
            <MoonIcon size={21} />
            {sleeping && <span className="absolute top-2 right-1.5 h-1.5 w-1.5 rounded-full bg-accent" />}
          </button>
        )}
        <button type="button" aria-label="Sound and EQ" onClick={() => setEqOpen(true)} className="grid h-11 w-10 place-items-center rounded-full text-text transition-colors hover:bg-white/[0.06]">
          <SlidersIcon size={22} />
        </button>
        <button type="button" aria-label="Open queue" onClick={() => p.setQueueOpen(true)} className="grid h-11 w-10 place-items-center rounded-full text-text transition-colors hover:bg-white/[0.06]">
          <QueueIcon size={24} />
        </button>
      </div>
    </div>
  );

  const art = (
    <div className={desktop ? '' : 'touch-none'} onPointerDown={desktop ? undefined : (e) => drag.start(e)}>
      <motion.div layoutId="np-art" className="aspect-square w-full" transition={{ duration: 0.46, ease: EASE_DRAWER }}>
        {/* Paused, the cover settles back a little; playing, it comes forward. A state you can read at a glance. */}
        <motion.div animate={{ scale: isPlaying ? 1 : 0.9 }} transition={spring} className="h-full w-full">
          <motion.div style={{ scale: artScale }} className="h-full w-full">
            <Artwork url={track.thumbnailUrl} alt={`${track.title} artwork`} className="h-full w-full shadow-[0_24px_60px_rgba(0,0,0,0.5)]" rounded="rounded-[20px]" />
          </motion.div>
        </motion.div>
      </motion.div>
    </div>
  );

  const details = (
    <>
      <div className="mb-4 flex items-center gap-3">
        <motion.div key={track.videoId} className="min-w-0 flex-1" variants={materialize} initial="hidden" animate="show">
          <h2 className={`font-semibold ${desktop ? 'line-clamp-2 text-[28px] leading-tight' : 'truncate text-[22px]'}`}>{track.title}</h2>
          <p className={`truncate text-muted ${desktop ? 'text-[17px]' : 'text-[15px]'}`}>{track.artist}</p>
        </motion.div>
        <LikeButton track={track} />
      </div>

      <Scrubber />
      {error && <p className="mt-1 text-center text-[13px] text-muted">{error}</p>}

      <div className="mt-3 flex items-center justify-between">
        <ToggleButton label="Shuffle" active={shuffle} onClick={p.toggleShuffle}>
          <ShuffleIcon size={21} />
        </ToggleButton>
        <motion.button whileTap={{ scale: 0.88 }} type="button" aria-label="Previous" onClick={p.previous} className="grid h-14 w-14 place-items-center">
          <PrevIcon size={30} />
        </motion.button>
        <PlayPauseButton playing={isPlaying} busy={isBuffering && isPlaying} onToggle={p.togglePlay} size={72} iconSize={32} className="bg-text text-bg" />
        <motion.button whileTap={{ scale: 0.88 }} type="button" aria-label="Next" onClick={() => p.next()} className="grid h-14 w-14 place-items-center">
          <NextIcon size={30} />
        </motion.button>
        <ToggleButton label={`Repeat ${repeat}`} active={repeat !== 'off'} onClick={p.cycleRepeat}>
          {repeat === 'one' ? <RepeatOneIcon size={21} /> : <RepeatIcon size={21} />}
        </ToggleButton>
      </div>
      <UpNextPeek className="mt-4" />
    </>
  );

  const sheets = (
    <>
      <BottomSheet open={queueOpen} onClose={() => p.setQueueOpen(false)} label="Queue" maxHeight="h-[75vh]" desktopAs="panel">
        <QueueList />
      </BottomSheet>
      <EqSheet open={eqOpen} onClose={() => setEqOpen(false)} />
      <SleepSheet open={sleepOpen} onClose={() => setSleepOpen(false)} />
    </>
  );

  if (desktop) {
    // Desktop: the whole window. Rather than sliding a 900 px wall up the screen, the cover flies up
    // from the player bar (shared layoutId), the backdrop fades in under it, and the rest comes into
    // focus around it. Leaving is quicker and smaller. Parent variants run the children's exits.
    return (
      <motion.section aria-label="Now playing" className="fixed inset-0 z-50 flex flex-col overflow-hidden" initial="hidden" animate="show" exit="exit" variants={npStage}>
        <motion.div className="absolute inset-0 isolate bg-bg" variants={npBackdrop}>
          <AmbientBackground intensity="vivid" reactive className="absolute inset-0" />
        </motion.div>
        <motion.div className="relative" variants={npRise}>
          {header}
        </motion.div>
        <div className="relative mx-auto grid min-h-0 w-full max-w-[1320px] flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-16 px-12 pb-8">
          {/* The cover takes whatever height the controls leave, so nothing is cut off on short laptop screens. */}
          {/* The title and controls keep a comfortable width even when a short screen shrinks the cover. */}
          <div className="mx-auto w-full max-w-[440px]">
            <div className="mx-auto w-full max-w-[clamp(220px,calc(100dvh-490px),440px)]">{art}</div>
            <motion.div variants={npRise}>
              <Visualizer className="mt-4 h-8 w-full [@media(max-height:800px)]:hidden" />
              <div className="mt-5">{details}</div>
            </motion.div>
          </div>
          <motion.div className="relative h-full min-h-0 py-6" variants={npRise}>
            <LyricsView
              track={track}
              fallback={
                <div className="flex h-full flex-col">
                  <h3 className="px-5 text-[18px] font-semibold">Similar songs</h3>
                  <p className="mb-3 px-5 text-[13px] text-muted">No lyrics for this one, so here's what goes well with it.</p>
                  <SimilarList />
                </div>
              }
            />
          </motion.div>
        </div>
        {sheets}
      </motion.section>
    );
  }

  return (
    <motion.section
      aria-label="Now playing"
      className="fixed inset-0 z-50 mx-auto flex max-w-[560px] flex-col overflow-hidden bg-bg"
      initial={{ y: '100%' }}
      animate={{ y: 0, transition: { duration: 0.46, ease: EASE_DRAWER } }}
      exit={{ y: '100%', transition: { duration: 0.3, ease: EASE_IN } }}
      drag="y"
      dragListener={false}
      dragControls={drag}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.6 }}
      onDragEnd={onDragEnd}
    >
      <AmbientBackground intensity="vivid" reactive className="absolute inset-0" />
      {header}

      <AnimatePresence mode="wait" initial={false}>
        {view === 'lyrics' ? (
          <motion.div
            key="lyrics"
            className="relative min-h-0 flex-1 px-5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <LyricsView track={track} />
          </motion.div>
        ) : (
          <motion.div
            key="art"
            className="relative flex min-h-0 flex-1 flex-col justify-center px-7"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="mx-auto w-full max-w-[clamp(180px,calc(100dvh-446px),420px)]">
              {art}
              <Visualizer className="mt-6 h-10 w-full [@media(max-height:700px)]:hidden" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative px-7 pb-[calc(var(--safe-bottom)+20px)]">{details}</div>
      {sheets}
    </motion.section>
  );
}

/** Desktop Now Playing choreography (see above). */
const npStage = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.06 } },
  exit: { transition: { staggerChildren: 0.02, staggerDirection: -1 } },
};
const npBackdrop = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.35, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: 0.26, ease: EASE_IN } },
};
const npRise = {
  hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: spring },
  exit: { opacity: 0, y: 6, filter: 'blur(2px)', transition: { duration: 0.16, ease: EASE_IN } },
};

function ToggleButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`relative grid h-11 w-11 place-items-center transition-colors duration-200 ${active ? 'text-accent' : 'text-muted'}`}
    >
      {children}
      <span className={`absolute bottom-0.5 h-1 w-1 rounded-full bg-accent transition-opacity duration-200 ${active ? 'opacity-100' : 'opacity-0'}`} />
    </button>
  );
}
