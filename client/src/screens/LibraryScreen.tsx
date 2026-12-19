import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { api } from '../api/client.ts';
import { Cover } from '../components/Cover.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { LibraryIcon, PlusIcon } from '../components/icons.tsx';
import { NewPlaylistForm } from '../components/NewPlaylistForm.tsx';
import { ImportSheet } from '../components/ImportSheet.tsx';
import { listItem } from '../components/TrackRow.tsx';
import { useDownloads } from '../stores/downloadStore.ts';
import { useLibrary } from '../stores/libraryStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { staggerList } from './SearchScreen.tsx';

export function LibraryScreen() {
  const liked = useLibrary((s) => s.liked);
  const playlists = useLibrary((s) => s.playlists);
  const loaded = useLibrary((s) => s.loaded);
  const downloads = useDownloads((s) => s.songs);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  return (
    <div className="px-5 pt-[max(env(safe-area-inset-top),20px)]">
      <header className="mb-5 flex items-center justify-between lg:pt-4">
        <h1 className="text-[28px] font-semibold lg:text-[40px]">Library</h1>
        <button
          type="button"
          aria-label="New playlist"
          onClick={() => setCreating((c) => !c)}
          className="grid h-10 w-10 place-items-center rounded-full bg-card text-text"
        >
          <PlusIcon size={20} />
        </button>
      </header>

      <button
        type="button"
        onClick={() => setImporting(true)}
        className="press mb-4 flex w-full items-center justify-center gap-2 rounded-[14px] bg-card py-3 text-[14px] font-medium text-text transition-colors hover:bg-card-hi active:bg-card-hi lg:w-auto lg:rounded-full lg:px-5 lg:py-2.5"
      >
        <span className="h-2 w-2 rounded-full bg-[#1ed760]" aria-hidden="true" />
        Import a Spotify playlist
      </button>
      <ImportSheet open={importing} onClose={() => setImporting(false)} />

      {creating && (
        <NewPlaylistForm
          onCancel={() => setCreating(false)}
          onCreate={async (name) => {
            await api.createPlaylist(name);
            await useLibrary.getState().refreshPlaylists();
            setCreating(false);
            useUi.getState().showToast(`Created ${name}`);
          }}
        />
      )}

      <motion.ul variants={staggerList} initial="hidden" animate="show" className="space-y-1">
        <LibraryRow to="/library/liked" title="Liked songs" subtitle={`${liked.length} ${liked.length === 1 ? 'song' : 'songs'}`} cover={<Cover urls={[]} liked className="h-16 w-16" />} />
        {downloads.length > 0 && (
          <LibraryRow
            to="/library/downloads"
            title="Downloads"
            subtitle={`On this device · ${downloads.length} ${downloads.length === 1 ? 'song' : 'songs'}`}
            cover={<Cover urls={downloads.slice(0, 4).map((d) => d.track.thumbnailUrl)} className="h-16 w-16" />}
          />
        )}
        {playlists.map((p) => (
          <LibraryRow
            key={p.id}
            to={`/playlist/${p.id}`}
            title={p.name}
            subtitle={`Playlist · ${p.trackCount} ${p.trackCount === 1 ? 'song' : 'songs'}`}
            cover={<Cover urls={p.coverUrls} className="h-16 w-16" />}
          />
        ))}
      </motion.ul>

      {loaded && playlists.length === 0 && !creating && (
        <EmptyState
          icon={<LibraryIcon />}
          title="No playlists yet"
          body="Make one for a mood, a drive, or a friend. Add songs from any ⋯ menu."
          action={
            <button type="button" onClick={() => setCreating(true)} className="rounded-full bg-text px-5 py-2.5 text-[14px] font-semibold text-bg">
              New playlist
            </button>
          }
        />
      )}
    </div>
  );
}

function LibraryRow({ to, title, subtitle, cover }: { to: string; title: string; subtitle: string; cover: React.ReactNode }) {
  return (
    <motion.li variants={listItem}>
      <Link to={to} className="flex items-center gap-4 rounded-[16px] p-1.5 transition-colors hover:bg-card active:bg-card">
        {cover}
        <div className="min-w-0">
          <div className="truncate text-[16px] font-medium">{title}</div>
          <div className="truncate text-[13px] text-muted">{subtitle}</div>
        </div>
      </Link>
    </motion.li>
  );
}
