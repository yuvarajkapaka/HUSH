import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { HistoryEntry } from '@hush/shared';
import { api } from '../api/client.ts';
import { reportListening } from '../lib/listening.ts';
import { EmptyState } from '../components/EmptyState.tsx';
import { ChevronLeftIcon, HistoryIcon } from '../components/icons.tsx';
import { TrackListSkeleton } from '../components/Skeleton.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { clockTime, dayLabel } from '../lib/format.ts';
import { EASE_IN, EASE_OUT, materialize, staggerList } from '../lib/motion.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { useUi } from '../stores/uiStore.ts';

/** Every song you've played, newest first, grouped by day. Older plays load as you scroll. */
export function HistoryScreen() {
  const navigate = useNavigate();
  const playTrack = usePlayer((s) => s.playTrack);
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.history().then(
      (page) => {
        setItems(page.items);
        setNext(page.nextBefore);
      },
      () => setError(true),
    );
  }, []);

  const loadMore = useCallback(async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.history(next);
      setItems((cur) => [...(cur ?? []), ...page.items]);
      setNext(page.nextBefore);
    } finally {
      setLoadingMore(false);
    }
  }, [next, loadingMore]);

  // Older plays arrive a little before you reach the end.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !next) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && void loadMore(), { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [next, loadMore]);

  // "Clear" asks twice: the first tap arms it for a few seconds.
  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 3500);
    return () => clearTimeout(t);
  }, [confirmClear]);

  const remove = (id: string) => {
    setItems((cur) => cur?.filter((h) => h.id !== id) ?? null);
    api.removeHistory(id).catch(() => useUi.getState().showToast("Couldn't remove that. Try again."));
  };

  const clearAll = async () => {
    if (!confirmClear) return setConfirmClear(true);
    setConfirmClear(false);
    try {
      // Anything heard up to now belongs to what's being cleared.
      await reportListening().catch(() => {});
      await api.clearHistory();
      setItems([]);
      setNext(null);
      useUi.getState().showToast('History cleared');
    } catch {
      useUi.getState().showToast("Couldn't clear history. Try again.");
    }
  };

  const groups = groupByDay(items ?? []);

  return (
    <div className="pt-[max(env(safe-area-inset-top),12px)] pb-6">
      <div className="flex items-center justify-between px-3">
        <button type="button" aria-label="Back" onClick={() => navigate(-1)} className="grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-white/[0.06]">
          <ChevronLeftIcon size={26} />
        </button>
        {!!items?.length && (
          <button
            type="button"
            onClick={clearAll}
            className={`press relative h-9 overflow-hidden rounded-full px-4 text-[13px] font-medium transition-colors duration-200 ${confirmClear ? 'bg-red-500/90 text-white' : 'bg-white/[0.07] text-muted hover:text-text'}`}
          >
            {/* The label swaps in place, so the button doesn't jump. */}
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={confirmClear ? 'sure' : 'clear'}
                className="block"
                initial={{ opacity: 0, y: 8, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.22, ease: EASE_OUT } }}
                exit={{ opacity: 0, y: -6, transition: { duration: 0.12, ease: EASE_IN } }}
              >
                {confirmClear ? 'Tap again to clear all' : 'Clear history'}
              </motion.span>
            </AnimatePresence>
          </button>
        )}
      </div>

      <motion.header className="px-5 pt-2 lg:pt-4" variants={materialize} initial="hidden" animate="show">
        <h1 className="text-[28px] font-semibold lg:text-[40px]">History</h1>
        <p className="mt-1 text-[14px] text-muted">Everything you've played, newest first.</p>
      </motion.header>

      <div className="mt-5 px-4">
        {error ? (
          <EmptyState title="History is resting" body="We couldn't load your plays. Try again in a moment." />
        ) : items === null ? (
          <TrackListSkeleton rows={8} />
        ) : items.length === 0 ? (
          <EmptyState icon={<HistoryIcon />} title="Nothing here yet" body="Songs you play show up here, with the day and time you played them." />
        ) : (
          groups.map((g) => (
            <section key={g.label} className="mb-4">
              {/* Day headers stick while their songs scroll under them. */}
              <h2 className="sticky top-0 z-10 -mx-4 bg-bg/80 px-5 py-2 text-[13px] font-semibold tracking-wide text-muted backdrop-blur-xl">{g.label}</h2>
              <motion.ul variants={staggerList} initial="hidden" animate="show" className="lg:grid lg:grid-cols-2 lg:gap-x-8">
                <AnimatePresence initial={false}>
                  {g.items.map((h) => (
                    <TrackRow
                      key={h.id}
                      track={h.track}
                      subtitle={`${h.track.artist} · ${clockTime(h.playedAt)}`}
                      onPlay={() => playTrack(h.track)}
                      onRemove={() => remove(h.id)}
                    />
                  ))}
                </AnimatePresence>
              </motion.ul>
            </section>
          ))
        )}
        <div ref={sentinel} aria-hidden="true" />
        {loadingMore && <TrackListSkeleton rows={3} />}
      </div>
    </div>
  );
}

function groupByDay(items: HistoryEntry[]): { label: string; items: HistoryEntry[] }[] {
  const groups: { label: string; items: HistoryEntry[] }[] = [];
  const now = new Date();
  for (const h of items) {
    const label = dayLabel(h.playedAt, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(h);
    else groups.push({ label, items: [h] });
  }
  return groups;
}
