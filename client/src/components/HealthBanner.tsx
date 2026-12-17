import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '../api/client.ts';
import { useDownloads } from '../stores/downloadStore.ts';
import { announceServerAwake } from '../lib/serverWake.ts';
import { CloudOffIcon } from './icons.tsx';

type Problem = 'offline' | 'waking' | 'server' | 'playback' | null;

const POLL_MS = 60_000;
const RETRY_MS = 10_000;
/** A ping slower than this means the server was asleep (Render's free plan) and is booting. */
const WAKE_AFTER_MS = 2500;
const WAKE_GIVE_UP_MS = 3 * 60_000;

/**
 * Resolves true once the server answers at all; Render holds requests while a sleeping service boots.
 * False when offline, gone too long, or `alive()` turns false.
 */
async function waitForServer(alive: () => boolean): Promise<boolean> {
  const until = Date.now() + WAKE_GIVE_UP_MS;
  while (alive() && Date.now() < until) {
    try {
      const res = await fetch('/api/ping', { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
      if (res.status < 500) return true; // 5xx: Render's proxy, the app isn't up yet
    } catch {
      /* not reachable yet */
    }
    if (!navigator.onLine) return false;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

/** A calm, dismissible note when something's wrong — never a red error wall. */
export function HealthBanner() {
  const [problem, setProblem] = useState<Problem>(null);
  const [waking, setWaking] = useState(false);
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

    // On open and on coming back to the app: if the server is slow to answer, it's waking up — say so.
    let probing = false;
    const wake = async () => {
      if (probing || !navigator.onLine) return;
      probing = true;
      let slow = false;
      const t = window.setTimeout(() => {
        slow = true;
        if (alive) setWaking(true);
      }, WAKE_AFTER_MS);
      const up = await waitForServer(() => alive);
      clearTimeout(t);
      probing = false;
      if (!alive) return;
      setWaking(false);
      if (up && slow) {
        recheck(); // don't sit on a stale "can't reach" until the next retry
        announceServerAwake();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void wake();
    };
    const onOnline = () => {
      recheck();
      void wake();
    };

    void check();
    void wake();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', recheck);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', recheck);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Offline wins; while the server is waking, its slow or failed checks aren't news.
  const shown: Problem = problem === 'offline' ? 'offline' : waking ? 'waking' : problem;
  const tail = hasDownloads ? ' Your downloads still play.' : '';
  const text =
    shown === 'offline'
      ? `You're offline.${tail}`
      : shown === 'waking'
        ? `Waking Hush up. This can take up to a minute.${hasDownloads ? ' Your downloads play meanwhile.' : ''}`
        : shown === 'server'
        ? `Can't reach Hush right now — trying again.${tail}`
        : shown === 'playback'
          ? 'New songs may be slow to start while we sort something out. Cached songs play fine.'
          : '';

  return (
    <AnimatePresence>
      {shown && dismissed !== shown && (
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
            onClick={() => setDismissed(shown)}
            className="flex w-full items-center gap-3 rounded-[14px] bg-card-hi/95 px-4 py-3 text-left text-[13px] leading-snug text-text shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur"
          >
            {shown === 'waking' ? (
              <span
                aria-hidden
                className="size-[16px] shrink-0 animate-spin rounded-full border-2 border-muted border-t-transparent motion-reduce:animate-none"
              />
            ) : (
              <CloudOffIcon size={18} className="shrink-0 text-muted" />
            )}
            <span className="flex-1">{text}</span>
            <span className="text-[12px] text-faint">Hide</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
