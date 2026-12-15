import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import type { HistoryEntry, Profile } from '@hush/shared';
import { api } from '../api/client.ts';
import { AccountSheet } from '../components/AccountSheet.tsx';
import { Artwork } from '../components/Artwork.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, HistoryIcon } from '../components/icons.tsx';
import { TrackListSkeleton } from '../components/Skeleton.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { clockTime, dayLabel, listeningTime } from '../lib/format.ts';
import { EASE_OUT, listItem, materialize, staggerList } from '../lib/motion.ts';
import { usePlayer } from '../stores/playerStore.ts';
import { useUser } from '../stores/userStore.ts';

/** You: listening stats, top artists and songs, recent history, and account settings. */
export function ProfileScreen() {
  const navigate = useNavigate();
  const user = useUser((s) => s.user);
  const { playTracks, playTrack } = usePlayer.getState();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recent, setRecent] = useState<HistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    api.profile().then(setProfile, () => setFailed(true));
    api.history().then(
      (p) => setRecent(p.items.slice(0, 5)),
      () => setRecent([]),
    );
  }, []);

  if (!user) return null;
  const since = new Date(profile?.user.createdAt ?? Date.now()).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const top = profile?.topTracks ?? [];

  return (
    <div className="pt-[max(env(safe-area-inset-top),12px)] pb-6">
      <div className="px-3">
        <button type="button" aria-label="Back" onClick={() => navigate(-1)} className="grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-white/[0.06]">
          <ChevronLeftIcon size={26} />
        </button>
      </div>

      {/* Who you are */}
      <motion.header
        className="flex flex-col items-center px-5 pt-1 text-center lg:flex-row lg:items-end lg:gap-7 lg:pt-4 lg:text-left"
        variants={materialize}
        initial="hidden"
        animate="show"
      >
        <div className="rounded-full shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
          <Avatar name={user.name} color={user.avatarColor} size={104} />
        </div>
        <div className="mt-4 min-w-0 lg:mt-0 lg:pb-2">
          <p className="text-[12px] font-semibold tracking-[0.18em] text-muted uppercase">Profile</p>
          <h1 className="truncate text-[30px] leading-tight font-semibold lg:text-[48px]">{user.name}</h1>
          <p className="mt-1 text-[14px] text-muted">{profile ? `Listening since ${since}` : ' '}</p>
        </div>
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          className="press relative mt-4 h-10 rounded-full bg-white/[0.08] px-5 text-[14px] font-medium transition-colors hover:bg-white/[0.12] lg:mb-2 lg:ml-auto"
        >
          {user.hasPin ? 'Account' : 'Add a PIN'}
          {!user.hasPin && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent" />}
        </button>
      </motion.header>

      {failed && (
        <div className="mt-8 px-5">
          <EmptyState title="Stats are resting" body="We couldn't load your profile. Try again in a moment." />
        </div>
      )}

      {/* Numbers */}
      <motion.dl variants={staggerList} initial="hidden" animate="show" className="mt-8 grid grid-cols-2 gap-3 px-5 lg:grid-cols-4">
        <Stat label="Plays" value={profile?.stats.plays} />
        <Stat label="Listening time" value={profile?.stats.minutes} format={listeningTime} />
        <Stat label="Different songs" value={profile?.stats.songs} />
        <Stat label="Liked songs" value={profile?.stats.liked} />
      </motion.dl>

      {/* Android app download, hidden inside the app itself */}
      {sessionStorage.getItem('hush-in-app') !== '1' && (
        <div className="mt-5 px-5">
          <a
            href="/hush.apk"
            download="Hush.apk"
            className="press flex items-center gap-3.5 rounded-[18px] border border-white/[0.05] bg-white/[0.04] px-4 py-3.5 transition-colors hover:bg-white/[0.07]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
              <DownloadIcon size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Get the Android app</span>
              <span className="block text-[13px] text-muted">Full screen, plays in the background · APK, 0.5 MB</span>
            </span>
            <ChevronRightIcon size={20} className="text-muted" />
          </a>
        </div>
      )}

      {/* Top artists */}
      {!!profile?.topArtists.length && (
        <section className="mt-9">
          <h2 className="mb-3 px-5 text-[18px] font-semibold">Your top artists</h2>
          <motion.ul
            variants={staggerList}
            initial="hidden"
            animate="show"
            className="no-scrollbar flex snap-x gap-4 overflow-x-auto scroll-px-5 px-5 pb-1 lg:grid lg:snap-none lg:grid-cols-[repeat(auto-fill,minmax(132px,1fr))] lg:gap-6 lg:overflow-visible"
          >
            {profile.topArtists.map((a, i) => (
              <motion.li key={a.name} variants={listItem} className="w-28 shrink-0 snap-start text-center lg:w-auto">
                <Link to={`/search?q=${encodeURIComponent(a.name)}`} className="group block">
                  <div className="relative transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1">
                    <Artwork url={a.thumbnailUrl} size={300} className="aspect-square w-full shadow-[0_10px_30px_rgba(0,0,0,0.3)]" rounded="rounded-full" />
                    {i < 3 && (
                      <span className="absolute -bottom-1 left-1/2 grid h-6 min-w-6 -translate-x-1/2 place-items-center rounded-full bg-text px-1.5 text-[12px] font-bold text-bg">{i + 1}</span>
                    )}
                  </div>
                  <div className="mt-3 truncate text-[14px] font-medium">{a.name}</div>
                  <div className="text-[12px] text-muted">
                    {a.plays} {a.plays === 1 ? 'play' : 'plays'}
                  </div>
                </Link>
              </motion.li>
            ))}
          </motion.ul>
        </section>
      )}

      <div className="mt-9 grid gap-9 px-4 lg:grid-cols-2 lg:gap-10">
        {/* Top songs */}
        <section>
          <h2 className="mb-1 px-1 text-[18px] font-semibold">Your top songs</h2>
          {profile === null && !failed ? (
            <TrackListSkeleton rows={5} />
          ) : top.length ? (
            <motion.ol variants={staggerList} initial="hidden" animate="show">
              {top.map((t, i) => (
                <TrackRow
                  key={t.track.videoId}
                  track={t.track}
                  subtitle={`${t.track.artist} · ${t.plays} ${t.plays === 1 ? 'play' : 'plays'}`}
                  onPlay={() =>
                    playTracks(
                      top.map((x) => x.track),
                      i,
                    )
                  }
                />
              ))}
            </motion.ol>
          ) : (
            <p className="px-1 py-3 text-[14px] text-muted">Play a few songs and your favourites show up here.</p>
          )}
        </section>

        {/* Recent history */}
        <section>
          <div className="mb-1 flex items-center justify-between px-1">
            <h2 className="text-[18px] font-semibold">Recently played</h2>
            <Link to="/history" className="press flex items-center gap-0.5 rounded-full py-1 pr-1 pl-3 text-[14px] font-medium text-muted transition-colors hover:text-text">
              See all <ChevronRightIcon size={18} />
            </Link>
          </div>
          {recent === null ? (
            <TrackListSkeleton rows={5} />
          ) : recent.length ? (
            <motion.ul variants={staggerList} initial="hidden" animate="show">
              {recent.map((h) => (
                <TrackRow key={h.id} track={h.track} subtitle={`${dayLabel(h.playedAt)} · ${clockTime(h.playedAt)}`} onPlay={() => playTrack(h.track)} />
              ))}
            </motion.ul>
          ) : (
            <EmptyState icon={<HistoryIcon />} title="Nothing played yet" body="Your listening history shows up here." />
          )}
        </section>
      </div>

      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
}

/** A number tile. Rarely viewed, so the figure counts up once (a quiet bit of delight); instant with reduced motion. */
function Stat({ label, value, format = (n) => n.toLocaleString() }: { label: string; value: number | undefined; format?: (n: number) => string }) {
  const reduced = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(Math.round(v)));

  useEffect(() => {
    if (value === undefined) return;
    if (reduced) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.9, ease: EASE_OUT });
    return () => controls.stop();
  }, [value, reduced, mv]);

  return (
    <motion.div variants={listItem} className="rounded-[18px] border border-white/[0.05] bg-white/[0.04] px-4 py-3.5">
      <dt className="text-[12px] font-medium text-muted">{label}</dt>
      <dd className="mt-1 font-display text-[26px] font-semibold tabular-nums">
        {value === undefined ? <span className="skeleton inline-block h-7 w-16 rounded-full align-middle" /> : <motion.span>{text}</motion.span>}
      </dd>
    </motion.div>
  );
}
