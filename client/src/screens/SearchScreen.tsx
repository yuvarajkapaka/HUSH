import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { staggerList } from '../lib/motion.ts';
import { trackKey, type SearchResponse, type SearchType, type Track } from '@hush/shared';
import { api } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { Artwork } from '../components/Artwork.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { CloseIcon, SearchIcon } from '../components/icons.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { TrackListSkeleton } from '../components/Skeleton.tsx';
import { listItem, TrackRow } from '../components/TrackRow.tsx';
import { useDebounced } from '../hooks/useDebounced.ts';
import { useAsync } from '../lib/useAsync.ts';
import { addRecentSearch, clearRecentSearches, getRecentSearches } from '../lib/recentSearches.ts';
import { usePlayer } from '../stores/playerStore.ts';

const TYPES: { value: SearchType; label: string }[] = [
  { value: 'songs', label: 'Songs' },
  { value: 'artists', label: 'Artists' },
  { value: 'albums', label: 'Albums' },
];

export { staggerList };

type Status = 'idle' | 'loading' | 'done' | 'error';

export function SearchScreen() {
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState(params.get('q') ?? '');
  const type = (params.get('type') as SearchType | null) ?? 'songs';
  const query = useDebounced(input.trim(), 300);
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [recent, setRecent] = useState(getRecentSearches);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const playTrack = usePlayer((s) => s.playTrack);
  // Asked for once per visit, so clearing the field shows them straight away.
  const picks = useAsync(() => api.homePicks(), []);
  const suggestions = <Suggestions songs={picks.data ?? []} loading={picks.status === 'loading'} onPlay={playTrack} />;

  // Get the top song ready while the person reads the results: tapping it then starts much sooner.
  const topSong = result?.type === 'songs' ? (result.items[0] ?? null) : null;
  useEffect(() => {
    if (!topSong || status !== 'done') return;
    const timer = setTimeout(() => {
      void ensureResolved(topSong)
        .then((t) => api.prefetch(t.videoId, audioEngine.format))
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [topSong, status]);

  // Focus the field on arrival, unless we're restoring an earlier search.
  const initialQuery = useRef(params.get('q'));
  useEffect(() => {
    if (!initialQuery.current) inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setParams(
      (p) => {
        if (query) p.set('q', query);
        else p.delete('q');
        return p;
      },
      { replace: true },
    );
    if (!query) {
      setStatus('idle');
      setResult(null);
      return;
    }
    const ctrl = new AbortController();
    setStatus('loading');
    api
      .search(query, type, ctrl.signal)
      .then((r) => {
        setResult(r);
        setStatus('done');
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setStatus(e instanceof Error && e.name === 'AbortError' ? 'idle' : 'error');
      });
    return () => ctrl.abort();
  }, [query, type, setParams]);

  const setType = (t: SearchType) =>
    setParams(
      (p) => {
        p.set('type', t);
        return p;
      },
      { replace: true },
    );

  const remember = () => {
    if (query) {
      addRecentSearch(query);
      setRecent(getRecentSearches());
    }
  };

  const searchFor = (q: string, t: SearchType = type) => {
    setInput(q);
    setType(t);
  };

  return (
    <div className="px-5 pt-[max(env(safe-area-inset-top),20px)]">
      <h1 className="mb-4 text-[28px] font-semibold lg:pt-4 lg:text-[40px]">Search</h1>

      <label className="flex h-12 items-center gap-3 rounded-[14px] bg-card px-4 text-muted ring-accent/60 transition-shadow focus-within:text-text focus-within:ring-2">
        <SearchIcon size={20} />
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && remember()}
          placeholder="Songs, artists, albums"
          enterKeyHint="search"
          className="h-full flex-1 bg-transparent text-[16px] text-text outline-none placeholder:text-muted"
          aria-label="Search"
        />
        {input && (
          <button type="button" aria-label="Clear search" onClick={() => setInput('')} className="p-1 text-muted">
            <CloseIcon size={18} />
          </button>
        )}
      </label>

      <div className="mt-4 mb-2">
        <Segmented id="search-type" options={TYPES} value={type} onChange={setType} />
      </div>

      {status === 'idle' && (
        <>
          <RecentSearches
            items={recent}
            onPick={(q) => searchFor(q)}
            onClear={() => {
              clearRecentSearches();
              setRecent([]);
            }}
          />
          {suggestions}
          <BrowseMoods onPick={(q) => searchFor(q, 'songs')} />
        </>
      )}
      {status === 'loading' && !result && <TrackListSkeleton />}
      {status === 'error' && (
        <EmptyState title="Search is resting" body="We couldn't reach the music source. Try again in a moment." />
      )}

      {result && status !== 'idle' && status !== 'error' && (
        <div className={`transition-opacity duration-200 ${status === 'loading' ? 'opacity-50' : ''}`}>
          {result.items.length === 0 ? (
            <>
              <EmptyState title="Nothing matched" body={`No ${result.type} for “${query}”. Try a different spelling.`} />
              {suggestions}
            </>
          ) : (
            <motion.ul
              // Keyed by tab only: the staggered cascade plays when results first appear or the tab
              // changes, not on every keystroke. Rows new to a refined query simply fade up together.
              key={result.type}
              variants={staggerList}
              initial="hidden"
              animate="show"
              className="mt-1 pb-4"
              onClick={remember}
            >
              {result.type === 'songs' &&
                result.items.map((t) => <TrackRow key={trackKey(t)} track={t} clip onPlay={() => playTrack(t)} />)}
              {result.type === 'artists' &&
                result.items.map((a) => (
                  <motion.li key={a.id} variants={listItem}>
                    <button
                      type="button"
                      onClick={() => searchFor(a.name, 'songs')}
                      className="flex w-full items-center gap-3 rounded-[12px] px-1 py-2 text-left active:bg-card"
                    >
                      <Artwork url={a.thumbnailUrl} size={120} className="h-12 w-12 shrink-0" rounded="rounded-full" />
                      <div className="min-w-0">
                        <div className="truncate text-[15px]">{a.name}</div>
                        <div className="truncate text-[13px] text-muted">{a.subtitle ?? 'Artist'}</div>
                      </div>
                    </button>
                  </motion.li>
                ))}
              {result.type === 'albums' &&
                result.items.map((al) => (
                  <motion.li key={al.id} variants={listItem}>
                    <button
                      type="button"
                      onClick={() => navigate(`/album/${al.id}`)}
                      className="flex w-full items-center gap-3 rounded-[12px] px-1 py-2 text-left active:bg-card"
                    >
                      <Artwork url={al.thumbnailUrl} size={120} className="h-12 w-12 shrink-0" />
                      <div className="min-w-0">
                        <div className="truncate text-[15px]">{al.title}</div>
                        <div className="truncate text-[13px] text-muted">
                          {al.artist}
                          {al.year ? ` · ${al.year}` : ''}
                        </div>
                      </div>
                    </button>
                  </motion.li>
                ))}
            </motion.ul>
          )}
        </div>
      )}
    </div>
  );
}

/** A few songs picked from your listening (popular ones until there's some). Hidden if there are none to show. */
function Suggestions({ songs, loading, onPlay }: { songs: Track[]; loading: boolean; onPlay: (t: Track) => void }) {
  if (!songs.length && !loading) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-1 text-[18px] font-semibold lg:text-[20px]">Suggested for you</h2>
      <p className="mb-2 text-[13px] text-muted">Tap the headphones to hear a clip first.</p>
      {songs.length ? (
        <motion.ul variants={staggerList} initial="hidden" animate="show" className="lg:grid lg:grid-cols-2 lg:gap-x-8">
          {songs.slice(0, 6).map((t) => (
            <TrackRow key={trackKey(t)} track={t} clip onPlay={() => onPlay(t)} />
          ))}
        </motion.ul>
      ) : (
        <TrackListSkeleton rows={6} />
      )}
    </section>
  );
}

/** Starting points for an empty search. Each tile is tinted by the current accent only, at a different angle. */
const MOODS: { label: string; q: string; at: string }[] = [
  { label: 'Bollywood hits', q: 'bollywood hits', at: '0% 0%' },
  { label: 'Punjabi', q: 'punjabi hits', at: '100% 0%' },
  { label: 'Chill', q: 'chill songs', at: '0% 100%' },
  { label: 'Romantic', q: 'romantic songs', at: '100% 100%' },
  { label: 'Workout', q: 'workout songs', at: '50% 0%' },
  { label: 'Lo-fi', q: 'lofi songs', at: '0% 50%' },
  { label: 'Party', q: 'party songs', at: '100% 50%' },
  { label: 'Indie', q: 'indie songs', at: '50% 100%' },
];

function BrowseMoods({ onPick }: { onPick: (q: string) => void }) {
  return (
    <section className="mt-8 pb-6">
      <h2 className="mb-3 text-[18px] font-semibold lg:text-[20px]">Browse</h2>
      <motion.ul variants={staggerList} initial="hidden" animate="show" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
        {MOODS.map((m) => (
          <motion.li key={m.label} variants={listItem}>
            <motion.button
              type="button"
              onClick={() => onPick(m.q)}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
              className="group relative isolate flex aspect-[16/9] w-full items-end overflow-hidden rounded-[18px] border border-white/[0.06] bg-card p-4 text-left"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 -z-10 opacity-70 transition-opacity duration-300 group-hover:opacity-100"
                style={{ background: `radial-gradient(120% 120% at ${m.at}, color-mix(in oklch, var(--accent) 42%, transparent), transparent 70%)` }}
              />
              <span className="text-[16px] font-semibold lg:text-[18px]">{m.label}</span>
            </motion.button>
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

function RecentSearches({ items, onPick, onClear }: { items: string[]; onPick: (q: string) => void; onClear: () => void }) {
  if (!items.length) return null;
  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted">Recent</h2>
        <button type="button" onClick={onClear} className="text-sm text-muted">
          Clear
        </button>
      </div>
      <ul>
          {items.map((q) => (
            <li key={q}>
              <button
                type="button"
                onClick={() => onPick(q)}
                className="flex w-full items-center gap-3 rounded-[12px] px-1 py-2.5 text-left text-[15px] active:bg-card"
              >
                <SearchIcon size={18} className="text-muted" />
                {q}
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}
