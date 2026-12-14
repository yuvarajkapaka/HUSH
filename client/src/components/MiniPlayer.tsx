import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { Artwork } from './Artwork.tsx';
import { NextIcon } from './icons.tsx';
import { PlayPauseButton } from './PlayPauseButton.tsx';

export function MiniPlayer() {
  const track = usePlayer(currentTrack);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const isBuffering = usePlayer((s) => s.isBuffering);
  const progress = usePlayer((s) => (s.duration ? s.position / s.duration : 0));
  const { togglePlay, next, setNowPlayingOpen } = usePlayer.getState();
  if (!track) return null;

  return (
    <div className="px-2 pb-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setNowPlayingOpen(true)}
        onKeyDown={(e) => e.key === 'Enter' && setNowPlayingOpen(true)}
        className="relative flex h-[var(--mini-h)] items-center gap-3 overflow-hidden rounded-[16px] bg-card-hi px-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.35)]"
      >
        <Artwork url={track.thumbnailUrl} size={120} className="h-11 w-11 shrink-0" rounded="rounded-[10px]" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{track.title}</div>
          <div className="truncate text-[12px] text-muted">{track.artist}</div>
        </div>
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
          <div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${progress})` }} />
        </div>
      </div>
    </div>
  );
}
