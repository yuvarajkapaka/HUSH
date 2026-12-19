import { useState } from 'react';
import { motion } from 'motion/react';
import { sameTrack, trackKey, type Track } from '@hush/shared';
import { listItem, staggerList } from '../lib/motion.ts';
import { similarSongs } from '../lib/similar.ts';
import { useAsync } from '../lib/useAsync.ts';
import { currentTrack, isRemote, usePlayer } from '../stores/playerStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { Artwork } from './Artwork.tsx';
import { EmptyState } from './EmptyState.tsx';
import { CheckIcon, NextIcon, PlusIcon } from './icons.tsx';
import { TrackListSkeleton } from './Skeleton.tsx';

/** Puts a song right after the current one (moving it up if it's already queued) and returns its queue id. */
function queueNext(track: Track): string | undefined {
  const p = usePlayer.getState();
  const upcoming = p.queue.slice(p.index + 1);
  const queued = upcoming.find((e) => sameTrack(e.track, track));
  if (queued) p.reorderUpcoming([queued, ...upcoming.filter((e) => e !== queued)]);
  else p.playNext(track);
  const s = usePlayer.getState();
  return s.queue[s.index + 1]?.uid;
}

/** Suggestions for the song that's playing: tap to play now, or line one up next. The rest of the queue stays. */
export function SimilarList({ className = '' }: { className?: string }) {
  const track = usePlayer(currentTrack);
  if (!track) return null;
  // Keyed by song, so a new song starts with a clean list instead of the last one's suggestions.
  return <Suggestions key={trackKey(track)} seed={track} className={className} />;
}

function Suggestions({ seed, className }: { seed: Track; className: string }) {
  const { status, data, reload } = useAsync(() => similarSongs(seed), []);
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const toast = useUi((s) => s.showToast);
  const jam = isRemote();
  const songs = (data ?? []).filter((t) => !sameTrack(t, seed)).slice(0, 25);

  const add = (t: Track) => {
    if (jam) usePlayer.getState().addToQueue(t);
    else queueNext(t);
    setAdded((s) => new Set(s).add(trackKey(t)));
    if (!jam) toast('Playing next'); // the Jam announces its own adds
  };
  const play = (t: Track) => {
    if (jam) return add(t); // a Jam plays in the room's order
    const uid = queueNext(t);
    if (uid) usePlayer.getState().jumpTo(uid);
  };

  return (
    <div className={`no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4 ${className}`}>
      {songs.length ? (
        <motion.ul variants={staggerList} initial="hidden" animate="show">
          {songs.map((t) => {
            const done = added.has(trackKey(t));
            return (
              <motion.li key={trackKey(t)} variants={listItem} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => play(t)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-white/[0.045] active:bg-white/[0.06]"
                >
                  <Artwork url={t.thumbnailUrl} size={120} className="h-11 w-11 shrink-0" rounded="rounded-[10px]" />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px]">{t.title}</span>
                    <span className="block truncate text-[13px] text-muted">{t.artist}</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={done ? `${t.title} added` : jam ? `Add ${t.title} to the Jam` : `Play ${t.title} next`}
                  title={jam ? 'Add to the Jam' : 'Play next'}
                  disabled={done}
                  onClick={() => add(t)}
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors ${done ? 'text-accent' : 'text-muted hover:bg-white/[0.06] hover:text-text'}`}
                >
                  {done ? <CheckIcon size={20} /> : jam ? <PlusIcon size={20} /> : <NextIcon size={18} />}
                </button>
              </motion.li>
            );
          })}
        </motion.ul>
      ) : status === 'loading' ? (
        <div className="px-1">
          <TrackListSkeleton rows={6} />
        </div>
      ) : (
        <EmptyState
          title="No suggestions yet"
          body="Couldn't find similar songs this time."
          action={
            <button type="button" onClick={reload} className="press rounded-full bg-white/[0.08] px-5 py-2.5 text-[14px] font-semibold text-text transition-colors hover:bg-white/[0.12]">
              Try again
            </button>
          }
        />
      )}
    </div>
  );
}
