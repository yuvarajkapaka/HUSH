import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { App } from './App.tsx';
import './index.css';

// Dev-only handles for debugging sync from the console; stripped from production builds.
if (import.meta.env.DEV) {
  void Promise.all([
    import('./audio/audioEngine.ts'),
    import('./stores/jamStore.ts'),
    import('./stores/playerStore.ts'),
    import('./stores/sleepStore.ts'),
  ]).then(([a, j, p, z]) =>
    Object.assign(window, { __hush: { audioEngine: a.audioEngine, useJam: j.useJam, usePlayer: p.usePlayer, useSleep: z.useSleep } }),
  );
}

// The Android app (a TWA) opens the site with an android-app:// referrer on launch only, so remember it for the session.
if (document.referrer.startsWith('android-app://')) sessionStorage.setItem('hush-in-app', '1');

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');

createRoot(root).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
