import { motion } from 'motion/react';
import type { Track } from '@hush/shared';
import { useDownloads } from '../stores/downloadStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { DownloadedIcon, DownloadIcon } from './icons.tsx';

/** Saves a whole list for offline listening, with a progress ring while it works. */
export function DownloadButton({ tracks }: { tracks: Track[] }) {
  const saved = useDownloads((s) => s.saved);
  const progress = useDownloads((s) => s.progress);
  const busy = Object.keys(progress).length > 0;

  // Unresolved catalogue tracks count as not saved yet.
  const done = tracks.filter((t) => t.videoId && saved.has(t.videoId)).length;
  const all = done === tracks.length;
  const current = Object.values(progress)[0] ?? 0;
  const fraction = tracks.length ? Math.min(1, (done + (busy ? current : 0)) / tracks.length) : 0;

  const onClick = () => {
    if (all) return useUi.getState().showToast('Saved on this device. Manage it in Library → Downloads.');
    if (busy) return useUi.getState().showToast('Downloading…');
    useUi.getState().showToast(`Downloading ${tracks.length - done} ${tracks.length - done === 1 ? 'song' : 'songs'}`);
    void useDownloads.getState().download(tracks);
  };

  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={all ? 'Downloaded' : busy ? `Downloading, ${Math.round(fraction * 100)}%` : 'Download for offline'}
      className={`relative grid h-12 w-12 place-items-center rounded-full bg-card ${all ? 'text-accent' : 'text-text'}`}
    >
      {busy && (
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
          <motion.circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={c}
            animate={{ strokeDashoffset: c * (1 - fraction) }}
            transition={{ duration: 0.3 }}
          />
        </svg>
      )}
      {all ? <DownloadedIcon size={22} /> : <DownloadIcon size={20} />}
    </button>
  );
}
