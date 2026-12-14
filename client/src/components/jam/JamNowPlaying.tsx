import type { RoomState } from '@hush/shared';
import { useJam } from '../../stores/jamStore.ts';
import { usePlayer } from '../../stores/playerStore.ts';
import { useUser } from '../../stores/userStore.ts';
import { Artwork } from '../Artwork.tsx';
import { NextIcon, PrevIcon, SkipVoteIcon } from '../icons.tsx';
import { PlayPauseButton } from '../PlayPauseButton.tsx';

export function JamNowPlaying({ room }: { room: RoomState }) {
  const me = useUser((s) => s.user?.id);
  const canControl = useJam((s) => s.canControl());
  const progress = usePlayer((s) => (s.duration ? s.position / s.duration : 0));
  const { togglePlay, next, previous, setNowPlayingOpen } = usePlayer.getState();
  const cur = room.current;
  const online = room.members.filter((m) => m.online).length;
  const needed = Math.floor(online / 2) + 1;
  const voted = !!me && room.skipVotes.includes(me);

  if (!cur) {
    return (
      <div className="mx-5 rounded-[16px] bg-card p-5 text-center">
        <div className="text-[16px] font-semibold">Nothing playing yet</div>
        <p className="mt-1 text-[14px] text-muted">Add a song to the queue and it starts for everyone.</p>
      </div>
    );
  }

  const addedBy = room.members.find((m) => m.userId === cur.addedBy)?.name;

  return (
    <div className="mx-5 overflow-hidden rounded-[16px] bg-card">
      <button type="button" onClick={() => setNowPlayingOpen(true)} className="flex w-full items-center gap-4 p-4 text-left">
        <Artwork url={cur.track.thumbnailUrl} size={240} className="h-16 w-16 shrink-0" />
        <div className="min-w-0">
          <div className="truncate text-[16px] font-semibold">{cur.track.title}</div>
          <div className="truncate text-[14px] text-muted">{cur.track.artist}</div>
          {addedBy && <div className="mt-0.5 truncate text-[12px] text-faint">Added by {addedBy}</div>}
        </div>
      </button>
      <div className="mx-4 h-[3px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full origin-left bg-accent transition-transform duration-200 ease-linear" style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="flex items-center justify-between px-3 py-2">
        <button
          type="button"
          onClick={() => useJam.getState().voteSkip()}
          disabled={voted}
          aria-label={`Vote to skip, ${room.skipVotes.length} of ${needed} votes`}
          className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-200 ${voted ? 'bg-card-hi text-accent' : 'text-muted'}`}
        >
          <SkipVoteIcon size={18} />
          {room.skipVotes.length > 0 ? `${room.skipVotes.length}/${needed}` : 'Vote skip'}
        </button>
        <div className={`flex items-center gap-1 ${canControl ? '' : 'opacity-40'}`}>
          <button type="button" aria-label="Previous" onClick={previous} className="grid h-11 w-11 place-items-center">
            <PrevIcon size={24} />
          </button>
          <PlayPauseButton playing={room.isPlaying} onToggle={togglePlay} size={48} iconSize={22} className="bg-text text-bg" />
          <button type="button" aria-label="Skip" onClick={() => next()} className="grid h-11 w-11 place-items-center">
            <NextIcon size={24} />
          </button>
        </div>
      </div>
    </div>
  );
}
