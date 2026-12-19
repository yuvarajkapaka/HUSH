import { ProfileScreen } from './screens/ProfileScreen.tsx';
import { HistoryScreen } from './screens/HistoryScreen.tsx';
import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT } from './lib/motion.ts';
import { AmbientBackground } from './components/AmbientBackground.tsx';
import { PlayerBar } from './components/desktop/PlayerBar.tsx';
import { Sidebar } from './components/desktop/Sidebar.tsx';
import { useIsDesktop } from './hooks/useIsDesktop.ts';
import { useScrollMemory } from './hooks/useScrollMemory.ts';
import { api } from './api/client.ts';
import { onServerAwake } from './lib/serverWake.ts';
import { installMediaSession } from './audio/mediaSession.ts';
import { installListening, reportListening } from './lib/listening.ts';
import { MiniPlayer } from './components/MiniPlayer.tsx';
import { NowPlaying } from './components/NowPlaying.tsx';
import { TabBar } from './components/TabBar.tsx';
import { Toast } from './components/Toast.tsx';
import { TrackSheet } from './components/TrackSheet.tsx';
import { useAccentSync } from './hooks/useAccentSync.ts';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts.ts';
import { AlbumScreen } from './screens/AlbumScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { JamLanding } from './screens/JamLanding.tsx';
import { DownloadsScreen } from './screens/DownloadsScreen.tsx';
import { useDownloads } from './stores/downloadStore.ts';

const JamRoom = lazy(() => import('./screens/JamRoom.tsx').then((m) => ({ default: m.JamRoom })));
import { FloatingReactions } from './components/jam/FloatingReactions.tsx';
import { HealthBanner } from './components/HealthBanner.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { LikedScreen } from './screens/LikedScreen.tsx';
import { Onboarding } from './screens/Onboarding.tsx';
import { PlaylistScreen } from './screens/PlaylistScreen.tsx';
import { SearchScreen } from './screens/SearchScreen.tsx';
import { rememberedRoom, useJam } from './stores/jamStore.ts';
import { useLibrary } from './stores/libraryStore.ts';
import { usePlayer } from './stores/playerStore.ts';
import { useUser } from './stores/userStore.ts';

export function App() {
  const user = useUser((s) => s.user);
  useEffect(() => installMediaSession(), []);
  useEffect(() => installListening(), []);
  useEffect(() => void useDownloads.getState().load().catch(() => {}), []);
  useAccentSync();
  useKeyboardShortcuts();

  const userId = user?.id;
  useEffect(() => {
    const me = useUser.getState().user;
    if (!me) return;
    // Re-register on every launch so a reset database heals itself, then load the library.
    // If the server is asleep or unreachable, keep trying (with backoff, and as soon as it wakes),
    // or Library and the hearts would stay empty until a reload.
    let alive = true;
    let done = false;
    let syncing = false;
    let retry = 0;
    let delay = 2000;
    const sync = async () => {
      if (!alive || done || syncing) return;
      syncing = true;
      clearTimeout(retry);
      try {
        const fresh = await api.register({ id: me.id, name: me.name, avatarColor: me.avatarColor });
        if (fresh.hasPin !== me.hasPin) useUser.getState().setUser({ ...me, hasPin: fresh.hasPin });
        void reportListening().catch(() => {}); // anything heard offline or cut off last time
        await useLibrary.getState().load();
        done = true;
      } catch {
        if (alive) retry = window.setTimeout(() => void sync(), delay);
        delay = Math.min(delay * 2, 30_000);
      } finally {
        syncing = false;
      }
    };
    void sync();
    const offAwake = onServerAwake(() => void sync());
    const onOnline = () => void sync();
    window.addEventListener('online', onOnline);
    // Refreshed mid-Jam? Rejoin quietly.
    const code = rememberedRoom();
    if (code) void useJam.getState().join(code);
    return () => {
      alive = false;
      clearTimeout(retry);
      offAwake();
      window.removeEventListener('online', onOnline);
    };
  }, [userId]);

  if (!user)
    return <Onboarding />;
  return <Shell />;
}

function Shell() {
  const nowPlayingOpen = usePlayer((s) => s.nowPlayingOpen);
  const location = useLocation();
  const desktop = useIsDesktop();
  const scroller = useScrollMemory<HTMLElement>();

  const routes = (
    // Screens arrive with a short fade and rise. No exit animation: switching sections stays instant.
    // Opacity and transform only (no filter), so fixed-position sheets inside a screen are unaffected once it settles.
    <motion.div key={location.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: EASE_OUT }}>
      <Routes location={location}>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/search" element={<SearchScreen />} />
        <Route path="/library" element={<LibraryScreen />} />
        <Route path="/library/liked" element={<LikedScreen />} />
        <Route path="/library/downloads" element={<DownloadsScreen />} />
        <Route path="/playlist/:id" element={<PlaylistScreen />} />
        <Route path="/album/:id" element={<AlbumScreen />} />
        <Route path="/jam" element={<JamLanding />} />
        <Route path="/profile" element={<ProfileScreen />} />
        <Route path="/history" element={<HistoryScreen />} />
        <Route
          path="/jam/:code"
          element={
            <Suspense fallback={null}>
              <JamRoom />
            </Suspense>
          }
        />
        <Route path="*" element={<HomeScreen />} />
      </Routes>
    </motion.div>
  );

  const overlays = (
    <>
      <AnimatePresence>{nowPlayingOpen && <NowPlaying key="np" />}</AnimatePresence>
      <TrackSheet />
      <FloatingReactions />
      <HealthBanner />
      <Toast />
    </>
  );

  if (desktop) {
    // Desktop: sidebar, a wide scrolling page, and a full-width player bar.
    return (
      <div className="flex h-full flex-col">
        <AmbientBackground reactive />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main ref={scroller} className="no-scrollbar min-w-0 flex-1 overflow-y-auto rounded-tl-[22px] border-t border-l border-white/[0.05] bg-bg/40 pb-10">
            <div className="mx-auto max-w-[1600px] px-4 xl:px-8">{routes}</div>
          </main>
        </div>
        <PlayerBar />
        {overlays}
      </div>
    );
  }

  // Phones and narrow windows, in the app or in a mobile browser.
  return (
    <div className="mx-auto flex h-full max-w-[560px] flex-col">
      <AmbientBackground />
      <main ref={scroller} className="no-scrollbar flex-1 overflow-y-auto pb-[calc(var(--mini-h)+var(--tabbar-h)+var(--safe-bottom)+24px)]">{routes}</main>
      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[560px]">
        <MiniPlayer />
        <TabBar />
      </div>
      {overlays}
    </div>
  );
}
