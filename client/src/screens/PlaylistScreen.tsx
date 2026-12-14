import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Reorder, useDragControls } from 'motion/react';
import type { PlaylistDetail, Track } from '@hush/shared';
import { api } from '../api/client.ts';
import { Artwork } from '../components/Artwork.tsx';
import { Cover } from '../components/Cover.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { CheckIcon, CloseIcon, GripIcon, MusicIcon, TrashIcon } from '../components/icons.tsx';
import { TrackListPage } from '../components/TrackListPage.tsx';
import { useAsync } from '../lib/useAsync.ts';
import { useLibrary } from '../stores/libraryStore.ts';
import { useUi } from '../stores/uiStore.ts';

/** Rows need stable keys even if a song appears twice. */
interface Row {
  key: string;
  track: Track;
}
const toRows = (tracks: Track[]): Row[] => tracks.map((track, i) => ({ key: `${track.videoId}:${i}`, track }));

export function PlaylistScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useUi((s) => s.showToast);
  const res = useAsync(() => api.playlist(id), [id]);
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (res.data) setPlaylist(res.data);
  }, [res.data]);

  const startEditing = () => {
    if (!playlist) return;
    setRows(toRows(playlist.tracks));
    setName(playlist.name);
    setEditing(true);
  };

  const save = async () => {
    if (!playlist) return;
    try {
      let next = playlist;
      if (name.trim() && name.trim() !== playlist.name) next = await api.renamePlaylist(playlist.id, name.trim());
      const order = rows.map((r) => r.track.videoId);
      if (order.join() !== playlist.tracks.map((t) => t.videoId).join()) next = await api.setPlaylistTracks(playlist.id, order);
      setPlaylist(next);
      setEditing(false);
      void useLibrary.getState().refreshPlaylists();
    } catch {
      toast("Couldn't save changes");
    }
  };

  const remove = async () => {
    if (!playlist) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
      return;
    }
    try {
      await api.deletePlaylist(playlist.id);
      await useLibrary.getState().refreshPlaylists();
      toast(`Deleted ${playlist.name}`);
      navigate('/library', { replace: true });
    } catch {
      toast("Couldn't delete the playlist");
    }
  };

  if (res.status === 'error' && !playlist) {
    return <EmptyState title="Playlist not found" body="It may have been deleted." />;
  }

  const actions = editing ? (
    <>
      <button type="button" onClick={() => setEditing(false)} aria-label="Cancel editing" className="grid h-11 w-11 place-items-center text-muted">
        <CloseIcon size={22} />
      </button>
      <button type="button" onClick={save} aria-label="Save playlist" className="grid h-11 w-11 place-items-center text-accent">
        <CheckIcon size={24} />
      </button>
    </>
  ) : (
    <>
      <button
        type="button"
        onClick={remove}
        aria-label={confirmDelete ? 'Tap again to delete' : 'Delete playlist'}
        className={`flex h-11 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors duration-200 ${confirmDelete ? 'bg-card text-text' : 'text-muted'}`}
      >
        <TrashIcon size={20} />
        {confirmDelete && 'Tap again to delete'}
      </button>
      <button type="button" onClick={startEditing} className="h-11 px-3 text-[14px] font-medium text-text">
        Edit
      </button>
    </>
  );

  return (
    <TrackListPage
      title={editing ? '' : (playlist?.name ?? ' ')}
      subtitle={playlist ? `${playlist.trackCount} ${playlist.trackCount === 1 ? 'song' : 'songs'}` : ''}
      cover={<Cover urls={playlist?.coverUrls ?? []} className="aspect-square w-full" />}
      tracks={playlist ? playlist.tracks : null}
      actions={playlist ? actions : null}
      empty={<EmptyState icon={<MusicIcon />} title="This playlist is empty" body="Add songs from the ⋯ menu on any song." />}
    >
      {editing ? (
        <div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            aria-label="Playlist name"
            className="mb-4 h-12 w-full rounded-[12px] bg-card px-4 text-center text-[18px] font-semibold outline-none"
          />
          <Reorder.Group axis="y" values={rows} onReorder={setRows} className="space-y-1.5">
            {rows.map((r) => (
              <EditRow key={r.key} row={r} onRemove={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} />
            ))}
          </Reorder.Group>
        </div>
      ) : undefined}
    </TrackListPage>
  );
}

function EditRow({ row, onRemove }: { row: Row; onRemove: () => void }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={controls}
      className="relative flex items-center gap-3 rounded-[12px] bg-card py-1.5 pr-1 pl-2"
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(0,0,0,0.45)', zIndex: 1 }}
    >
      <button type="button" aria-label={`Remove ${row.track.title}`} onClick={onRemove} className="grid h-9 w-9 place-items-center text-muted">
        <CloseIcon size={18} />
      </button>
      <Artwork url={row.track.thumbnailUrl} size={120} className="h-10 w-10 shrink-0" rounded="rounded-[8px]" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px]">{row.track.title}</div>
        <div className="truncate text-[12px] text-muted">{row.track.artist}</div>
      </div>
      <span
        aria-label="Drag to reorder"
        onPointerDown={(e) => controls.start(e)}
        className="grid h-10 w-10 cursor-grab touch-none place-items-center text-muted"
      >
        <GripIcon size={20} />
      </span>
    </Reorder.Item>
  );
}
