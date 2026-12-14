import { useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { api } from './api/client.ts';
import { installMediaSession } from './audio/mediaSession.ts';
import { MiniPlayer } from './components/MiniPlayer.tsx';
import { NowPlaying } from './components/NowPlaying.tsx';
import { TabBar } from './components/TabBar.tsx';
import { Toast } from './components/Toast.tsx';
import { TrackSheet } from './components/TrackSheet.tsx';
import { useAccentSync } from './hooks/useAccentSync.ts';
import { AlbumScreen } from './screens/AlbumScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { LibraryScreen } from './screens/LibraryScreen.tsx';
import { LikedScreen } from './screens/LikedScreen.tsx';
import { Onboarding } from './screens/Onboarding.tsx';
import { PlaylistScreen } from './screens/PlaylistScreen.tsx';
import { SearchScreen } from './screens/SearchScreen.tsx';
import { useLibrary } from './stores/libraryStore.ts';
import { usePlayer } from './stores/playerStore.ts';
import { useUser } from './stores/userStore.ts';

function Placeholder({ title }: { title: string }) {
  return (
    <div className="px-5 pt-[max(env(safe-area-inset-top),20px)]">
      <h1 className="text-[28px] font-semibold">{title}</h1>
    </div>
  );
}

export function App() {
  const user = useUser((s) => s.user);
  useEffect(() => installMediaSession(), []);
  useAccentSync();

  useEffect(() => {
    if (!user) return;
    // Re-register on every launch so a reset database heals itself, then load the library.
    void api
      .register(user)
      .then(() => useLibrary.getState().load())
      .catch(() => {});
  }, [user]);

  if (!user) return <Onboarding />;
  return <Shell />;
}

function Shell() {
  const nowPlayingOpen = usePlayer((s) => s.nowPlayingOpen);
  return (
    <div className="mx-auto flex h-full max-w-[560px] flex-col">
      <main className="no-scrollbar flex-1 overflow-y-auto pb-[calc(var(--mini-h)+var(--tabbar-h)+var(--safe-bottom)+24px)]">
        <Routes>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/search" element={<SearchScreen />} />
          <Route path="/library" element={<LibraryScreen />} />
          <Route path="/library/liked" element={<LikedScreen />} />
          <Route path="/playlist/:id" element={<PlaylistScreen />} />
          <Route path="/album/:id" element={<AlbumScreen />} />
          <Route path="/jam/*" element={<Placeholder title="Jam" />} />
          <Route path="*" element={<HomeScreen />} />
        </Routes>
      </main>
      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[560px]">
        <MiniPlayer />
        <TabBar />
      </div>
      <AnimatePresence>{nowPlayingOpen && <NowPlaying key="np" />}</AnimatePresence>
      <TrackSheet />
      <Toast />
    </div>
  );
}
