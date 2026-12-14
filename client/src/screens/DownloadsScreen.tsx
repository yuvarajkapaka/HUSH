import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Cover } from '../components/Cover.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { DownloadIcon, TrashIcon } from '../components/icons.tsx';
import { TrackListPage } from '../components/TrackListPage.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { useDownloads } from '../stores/downloadStore.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { staggerList } from './SearchScreen.tsx';

const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);

export function DownloadsScreen() {
  const songs = useDownloads((s) => s.songs);
  const tracks = songs.map((s) => s.track);
  const total = songs.reduce((n, s) => n + s.size, 0);

  return (
    <TrackListPage
      title="Downloads"
      subtitle={songs.length ? `${songs.length} ${songs.length === 1 ? 'song' : 'songs'} · ${mb(total)} on this device` : 'Nothing saved yet'}
      cover={<Cover urls={tracks.slice(0, 4).map((t) => t.thumbnailUrl)} className="aspect-square w-full" />}
      tracks={tracks}
      downloadable={false}
      empty={
        <EmptyState
          icon={<DownloadIcon />}
          title="Listen without internet"
          body="Open any playlist or album and tap the download button. Songs save to this device."
          action={
            <Link to="/library" className="rounded-full bg-text px-5 py-2.5 text-[14px] font-semibold text-bg">
              Go to Library
            </Link>
          }
        />
      }
    >
      <motion.ul variants={staggerList} initial="hidden" animate="show">
        {songs.map((s, i) => (
          <div key={s.track.videoId} className="flex items-center">
            <div className="min-w-0 flex-1">
              <TrackRow track={s.track} subtitle={`${s.track.artist} · ${mb(s.size)}`} onPlay={() => usePlayer.getState().playTracks(tracks, i)} />
            </div>
            <button
              type="button"
              aria-label={`Remove ${s.track.title} from downloads`}
              onClick={() => void useDownloads.getState().remove(s.track.videoId)}
              className="grid h-11 w-10 shrink-0 place-items-center text-faint"
            >
              <TrashIcon size={18} />
            </button>
          </div>
        ))}
      </motion.ul>
    </TrackListPage>
  );
}
