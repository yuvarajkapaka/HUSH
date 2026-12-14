import { imgUrl } from '../api/client.ts';
import { currentTrack, usePlayer } from '../stores/playerStore.ts';
import { audioEngine } from './audioEngine.ts';

/** Lock-screen, notification and earphone controls. */
let installed = false;

export function installMediaSession(): void {
  if (installed || !('mediaSession' in navigator)) return;
  installed = true;
  const ms = navigator.mediaSession;
  const player = () => usePlayer.getState();

  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => player().togglePlay()],
    ['pause', () => player().togglePlay()],
    ['nexttrack', () => player().next()],
    ['previoustrack', () => player().previous()],
    ['seekto', (d) => d.seekTime !== undefined && player().seek(d.seekTime)],
    ['seekbackward', (d) => player().seek(Math.max(0, audioEngine.currentTime - (d.seekOffset ?? 10)))],
    ['seekforward', (d) => player().seek(audioEngine.currentTime + (d.seekOffset ?? 10))],
  ];
  for (const [action, handler] of handlers) {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      /* action unsupported on this browser */
    }
  }

  let lastId: string | null = null;
  usePlayer.subscribe((s) => {
    const t = currentTrack(s);
    if (t && t.videoId !== lastId) {
      lastId = t.videoId;
      const art = new URL(imgUrl(t.thumbnailUrl, 512), location.origin).href;
      ms.metadata = new MediaMetadata({
        title: t.title,
        artist: t.artist,
        album: t.album ?? '',
        artwork: [{ src: art, sizes: '512x512', type: 'image/jpeg' }],
      });
    }
    ms.playbackState = s.isPlaying ? 'playing' : 'paused';
  });

  const updatePosition = () => {
    const d = audioEngine.duration;
    if (!d) return;
    try {
      ms.setPositionState({
        duration: d,
        position: Math.min(audioEngine.currentTime, d),
        playbackRate: audioEngine.el.playbackRate || 1,
      });
    } catch {
      /* ignore invalid states during loads */
    }
  };
  audioEngine.on('durationchange', updatePosition);
  audioEngine.on('playing', updatePosition);
  audioEngine.on('pause', updatePosition);
  audioEngine.el.addEventListener('seeked', updatePosition);
}
