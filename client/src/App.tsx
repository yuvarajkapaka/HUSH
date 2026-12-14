import { useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { installMediaSession } from './audio/mediaSession.ts';
import { MiniPlayer } from './components/MiniPlayer.tsx';
import { NowPlaying } from './components/NowPlaying.tsx';
import { TabBar } from './components/TabBar.tsx';
import { Toast } from './components/Toast.tsx';
import { TrackSheet } from './components/TrackSheet.tsx';
import { useAccentSync } from './hooks/useAccentSync.ts';
import { SearchScreen } from './screens/SearchScreen.tsx';
import { usePlayer } from './stores/playerStore.ts';

function Placeholder({ title }: { title: string }) {
  return (
    <div className="px-5 pt-[max(env(safe-area-inset-top),20px)]">
      <h1 className="text-[28px] font-semibold">{title}</h1>
    </div>
  );
}

export function App() {
  useEffect(() => installMediaSession(), []);
  useAccentSync();
  const nowPlayingOpen = usePlayer((s) => s.nowPlayingOpen);

  return (
    <div className="mx-auto flex h-full max-w-[560px] flex-col">
      <main className="no-scrollbar flex-1 overflow-y-auto pb-[calc(var(--mini-h)+var(--tabbar-h)+var(--safe-bottom)+24px)]">
        <Routes>
          <Route path="/" element={<Placeholder title="Home" />} />
          <Route path="/search" element={<SearchScreen />} />
          <Route path="/library" element={<Placeholder title="Library" />} />
          <Route path="/jam" element={<Placeholder title="Jam" />} />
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
