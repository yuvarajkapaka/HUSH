import { ModeSwitch } from '../components/ModeSwitch.tsx';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { trackKey } from '@hush/shared';
import { api } from '../api/client.ts';
import { AccountSheet } from '../components/AccountSheet.tsx';
import { AppDownloadCard } from '../components/AppDownloadCard.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { HeroCard } from '../components/HeroCard.tsx';
import { MusicIcon } from '../components/icons.tsx';
import { CardRowSkeleton, TrackListSkeleton } from '../components/Skeleton.tsx';
import { TrackCard } from '../components/TrackCard.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { useAsync } from '../lib/useAsync.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { useUser } from '../stores/userStore.ts';
import { staggerList } from './SearchScreen.tsx';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Late night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomeScreen() {
  const navigate = useNavigate();
  const user = useUser((s) => s.user);
  const playTracks = usePlayer((s) => s.playTracks);
  const playTrack = usePlayer((s) => s.playTrack);
  const feed = useAsync(() => api.home(), []);
  // Asked for alongside the feed, so Recently played never waits on the (slower) suggestions.
  const pickReq = useAsync(() => api.homePicks(), []);
  const recent = feed.data?.recentlyPlayed ?? [];
  const cachedPicks = feed.data?.quickPicks ?? [];
  const picks = pickReq.data?.length ? pickReq.data : cachedPicks;
  const loading = feed.status === 'loading' && !feed.data;
  const picksLoading = !picks.length && (loading || pickReq.status === 'loading');
  const [accountOpen, setAccountOpen] = useState(false);

  return (
    <div className="pt-[max(env(safe-area-inset-top),20px)]">
      <header className="flex items-center justify-between px-5">
        <h1 className="text-[28px] font-semibold lg:pt-4 lg:text-[40px]">{greeting()}</h1>
        {user && (
          <button type="button" onClick={() => navigate('/profile')} aria-label="Your profile" className="press relative rounded-full lg:hidden">
            <Avatar name={user.name} color={user.avatarColor} size={34} />
            {/* A quiet nudge until the account has a PIN (otherwise it only lives on this phone). */}
            {!user.hasPin && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent" />}
          </button>
        )}
      </header>
      <div className="mt-4 px-5 lg:hidden">
        <ModeSwitch id="home" className="w-fit" />
      </div>
      <AppDownloadCard className="mt-5 px-5 lg:max-w-md" />

      {recent[0] && (
        <div className="mt-6">
          <HeroCard track={recent[0]} onPlay={() => playTracks(recent, 0)} onShuffle={() => playTracks(recent, 0, { shuffle: true })} />
        </div>
      )}

      <section className="mt-8">
        <div className="mb-3 flex items-baseline justify-between px-5">
          <h2 className="text-[18px] font-semibold lg:text-[20px]">Recently played</h2>
          {recent.length > 0 && (
            <Link to="/history" className="text-[13px] font-medium text-muted transition-colors hover:text-text">
              See all
            </Link>
          )}
        </div>
        {loading ? (
          <div className="px-5">
            <CardRowSkeleton />
          </div>
        ) : recent.length ? (
          <motion.ul
            variants={staggerList}
            initial="hidden"
            animate="show"
            className="no-scrollbar flex snap-x gap-4 overflow-x-auto scroll-px-5 px-5 pb-1 lg:grid lg:snap-none lg:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] lg:gap-x-6 lg:gap-y-7 lg:overflow-visible"
          >
            {recent.map((t, i) => (
              <TrackCard key={trackKey(t)} track={t} onPlay={() => playTracks(recent, i)} />
            ))}
          </motion.ul>
        ) : (
          <div className="mx-5 rounded-[16px] bg-card">
            <EmptyState
              icon={<MusicIcon />}
              title="Nothing played yet"
              body="Songs you play show up here so you can get back to them."
              action={
                <Link to="/search" className="rounded-full bg-text px-5 py-2.5 text-[14px] font-semibold text-bg">
                  Find a song
                </Link>
              }
            />
          </div>
        )}
      </section>

      <section className="mt-9 px-5">
        <h2 className="mb-1 text-[18px] font-semibold lg:text-[20px]">Quick picks</h2>
        <p className="mb-2 text-[13px] text-muted">{recent.length ? 'Based on what you played last' : 'Popular right now'}</p>
        {picksLoading ? (
          <TrackListSkeleton rows={6} />
        ) : picks.length ? (
          <motion.ul variants={staggerList} initial="hidden" animate="show" className="lg:grid lg:grid-cols-2 lg:gap-x-8">
            {picks.map((t) => (
              <TrackRow key={trackKey(t)} track={t} onPlay={() => playTrack(t)} />
            ))}
          </motion.ul>
        ) : (
          <EmptyState
            title="No picks right now"
            body="Couldn't fetch suggestions this time."
            action={
              <button
                type="button"
                onClick={pickReq.reload}
                className="press rounded-full bg-card px-5 py-2.5 text-[14px] font-semibold text-text transition-colors hover:bg-card-hi"
              >
                Try again
              </button>
            }
          />
        )}
      </section>
      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
}
