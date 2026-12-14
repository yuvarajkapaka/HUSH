import { useState } from 'react';
import { api } from '../api/client.ts';
import { isLikedIn, useLibrary } from '../stores/libraryStore.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { Artwork } from './Artwork.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { NewPlaylistForm } from './NewPlaylistForm.tsx';
import { HeartFilledIcon, HeartIcon, NextIcon, PlusIcon, QueueIcon } from './icons.tsx';

/** Long-press style options for any song: queue, like, add to playlist. */
export function TrackSheet() {
  const track = useUi((s) => s.sheetTrack);
  const close = useUi((s) => s.closeTrackSheet);
  const toast = useUi((s) => s.showToast);
  const liked = useLibrary((s) => (track ? isLikedIn(s.likedIds, track) : false));
  const playlists = useLibrary((s) => s.playlists);
  const [picking, setPicking] = useState(false);
  const [creating, setCreating] = useState(false);

  const done = (msg: string) => {
    toast(msg);
    setPicking(false);
    close();
  };

  return (
    <BottomSheet
      open={track !== null}
      onClose={() => {
        setPicking(false);
        close();
      }}
      label="Song options"
    >
      {track && (
        <div className="no-scrollbar overflow-y-auto px-3 pb-2">
          <div className="flex items-center gap-3 px-2 pb-3">
            <Artwork url={track.thumbnailUrl} size={120} className="h-12 w-12 shrink-0" rounded="rounded-[10px]" />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-medium">{track.title}</div>
              <div className="truncate text-[13px] text-muted">{track.artist}</div>
            </div>
          </div>
          {!picking ? (
            <ul>
              <SheetAction icon={<NextIcon size={20} />} label="Play next" onClick={() => (usePlayer.getState().playNext(track), done('Playing next'))} />
              <SheetAction icon={<QueueIcon size={20} />} label="Add to queue" onClick={() => (usePlayer.getState().addToQueue(track), done('Added to queue'))} />
              <SheetAction
                icon={liked ? <HeartFilledIcon size={20} /> : <HeartIcon size={20} />}
                label={liked ? 'Remove from liked songs' : 'Like'}
                onClick={() => (useLibrary.getState().toggleLike(track), done(liked ? 'Removed from liked songs' : 'Added to liked songs'))}
              />
              <SheetAction icon={<PlusIcon size={20} />} label="Add to playlist" onClick={() => setPicking(true)} />
            </ul>
          ) : (
            <ul>
              {creating ? (
                <li>
                  <NewPlaylistForm
                    onCancel={() => setCreating(false)}
                    onCreate={async (name) => {
                      await api.createPlaylist(name, [await ensureResolved(track)]);
                      await useLibrary.getState().refreshPlaylists();
                      setCreating(false);
                      done(`Added to ${name}`);
                    }}
                  />
                </li>
              ) : (
                <SheetAction icon={<PlusIcon size={20} />} label="New playlist" onClick={() => setCreating(true)} />
              )}
              {playlists.map((pl) => (
                <SheetAction
                  key={pl.id}
                  icon={<Artwork url={pl.coverUrls[0] ?? ''} size={120} className="h-6 w-6" rounded="rounded-[6px]" />}
                  label={pl.name}
                  onClick={() => {
                    void ensureResolved(track)
                      .then((t) => api.addToPlaylist(pl.id, t))
                      .then(() => useLibrary.getState().refreshPlaylists())
                      .then(
                        () => done(`Added to ${pl.name}`),
                        () => toast("Couldn't add to playlist"),
                      );
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function SheetAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-4 rounded-[12px] px-3 py-3 text-left text-[15px] transition-colors active:bg-card-hi"
      >
        <span className="grid w-6 place-items-center text-muted">{icon}</span>
        {label}
      </button>
    </li>
  );
}
