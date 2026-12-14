import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import type { ImportJob } from '@hush/shared';
import { ApiError, api } from '../api/client.ts';
import { useLibrary } from '../stores/libraryStore.ts';
import { BottomSheet } from './BottomSheet.tsx';

/** Paste a Spotify playlist link; songs are matched to YouTube audio in the background. */
export function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [job, setJob] = useState<ImportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!job || job.status !== 'running') return;
    const t = setInterval(() => {
      api.importStatus(job.id).then(setJob, () => {});
    }, 1000);
    return () => clearInterval(t);
  }, [job]);

  useEffect(() => {
    if (job?.status === 'done') void useLibrary.getState().refreshPlaylists();
  }, [job?.status]);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setJob(await api.importPlaylist(url.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    onClose();
    if (job?.status !== 'running') {
      setJob(null);
      setUrl('');
      setError(null);
    }
  };

  const pct = job && job.total ? job.processed / job.total : 0;

  return (
    <BottomSheet open={open} onClose={close} label="Import from Spotify">
      <div className="px-5 pb-4">
        <h2 className="text-[20px] font-semibold">Import from Spotify</h2>
        {!job ? (
          <form onSubmit={start}>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">
              Paste a public playlist link. Each song is matched to the same recording on YouTube Music, checking length and artist.
            </p>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://open.spotify.com/playlist/…"
              aria-label="Spotify playlist link"
              inputMode="url"
              className="mt-4 h-12 w-full rounded-[12px] bg-card-hi px-4 text-[15px] outline-none placeholder:text-muted"
            />
            {error && <p className="mt-3 text-[14px] text-muted">{error}</p>}
            <button
              type="submit"
              disabled={!url.trim() || busy}
              className="mt-5 h-12 w-full rounded-full bg-text text-[15px] font-semibold text-bg disabled:opacity-40"
            >
              {busy ? 'Reading playlist…' : 'Import'}
            </button>
          </form>
        ) : (
          <div className="mt-3">
            <div className="truncate text-[15px] font-medium">{job.name}</div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <motion.div className="h-full origin-left rounded-full bg-accent" animate={{ scaleX: pct }} transition={{ duration: 0.3 }} />
            </div>
            <p className="mt-2 text-[13px] text-muted">
              {job.status === 'running' && `Matching ${job.processed} of ${job.total}…`}
              {job.status === 'done' &&
                `Matched ${job.matched} of ${job.total} songs${job.matched < job.total ? '. The rest had no exact recording on YouTube.' : '.'}`}
              {job.status === 'error' && (job.error ?? 'Import failed')}
            </p>
            {job.status === 'done' && job.playlistId && (
              <button
                type="button"
                onClick={() => {
                  const id = job.playlistId;
                  setJob(null);
                  setUrl('');
                  onClose();
                  navigate(`/playlist/${id}`);
                }}
                className="mt-5 h-12 w-full rounded-full bg-text text-[15px] font-semibold text-bg"
              >
                Open playlist
              </button>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
