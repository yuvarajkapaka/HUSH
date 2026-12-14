import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '../api/client.ts';
import { useDownloads } from '../stores/downloadStore.ts';
import { CloudOffIcon } from './icons.tsx';

type Problem = 'offline' | 'server' | 'playback' | null;

const POLL_MS = 60_000;
const RETRY_MS = 10_000;

/** A calm, dismissible note when something's wrong — never a red error wall. */
export function HealthBanner() {
  const [problem, setProblem] = useState<Problem>(null);
  const [dismissed, setDismissed] = useState<Problem>(null);
  const hasDownloads = useDownloads((s) => s.songs.length > 0);

  useEffect(() => {
    let timer = 0;
    let alive = true;
    const check = async () => {
      let next: Problem = null;
      if (!navigator.onLine) next = 'offline';
      else {
        try {
          const h = await api.health();
          if (!h.ytdlp.ok) next = 'playback';
        } catch {
          next = 'server';
        }
      }
      if (!alive) return;
      setProblem(next);
      if (next === null) setDismissed(null);
      timer = window.setTimeout(check, next ? RETRY_MS : POLL_MS);
    };
    const recheck = () => {
      clearTimeout(timer);
      void check();
    };
    void check();
    window.addEventListener('online', recheck);
    window.addEventListener('offline', recheck);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('online', recheck);
      window.removeEventListener('offline', recheck);
    };
  }, []);

  const tail = hasDownloads ? ' Your downloads still play.' : '';
  const text =
    problem === 'offline'
      ? `You're offline.${tail}`
      : problem === 'server'
        ? `Can't reach Hush right now — trying again.${tail}`
        : problem === 'playback'
          ? 'New songs may be slow to start while we sort something out. Cached songs play fine.'
          : '';

  return (
    <AnimatePresence>
      {problem && dismissed !== problem && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-x-0 top-0 z-[55] mx-auto max-w-[560px] px-3 pt-[max(env(safe-area-inset-top),8px)]"
        >
          <button
            type="button"
            onClick={() => setDismissed(problem)}
            className="flex w-full items-center gap-3 rounded-[14px] bg-card-hi/95 px-4 py-3 text-left text-[13px] leading-snug text-text shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur"
          >
            <CloudOffIcon size={18} className="shrink-0 text-muted" />
            <span className="flex-1">{text}</span>
            <span className="text-[12px] text-faint">Hide</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
