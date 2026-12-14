import { useVolume } from '../stores/volumeStore.ts';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { audioEngine } from '../audio/audioEngine.ts';
import { usePlayer } from '../stores/playerStore.ts';

/**
 * Desktop shortcuts:
 *   Space / K        play or pause
 *   ← / →            back / forward 5 seconds
 *   Shift + ← / →    previous / next song
 *   /                search
 *   Esc              close Now Playing
 */
export function useKeyboardShortcuts(): void {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target instanceof Element ? e.target : null;
      const typing = el?.closest('input, textarea, select, [contenteditable="true"]');
      if (typing) return;
      const p = usePlayer.getState();
      const hasTrack = p.queue.length > 0;
      // A focused button already reacts to Space/Enter itself.
      const onControl = el?.closest('button, a, [role="tab"], [role="slider"]');

      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          if (onControl && e.key === ' ') return;
          if (!hasTrack) return;
          e.preventDefault();
          p.togglePlay();
          break;
        case 'ArrowRight':
        case 'ArrowLeft': {
          if (!hasTrack || onControl?.matches('[role="slider"]')) return;
          e.preventDefault();
          const forward = e.key === 'ArrowRight';
          if (e.shiftKey) {
            if (forward) p.next();
            else p.previous();
          } else {
            p.seek(Math.max(0, audioEngine.currentTime + (forward ? 5 : -5)));
          }
          break;
        }
        case 'ArrowUp':
        case 'ArrowDown': {
          // Ctrl/Cmd + Up/Down: volume, 5% a press. Plain arrows keep scrolling the page.
          if (!hasTrack || !(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          const v = useVolume.getState();
          v.setVolume((v.muted ? 0 : v.volume) + (e.key === 'ArrowUp' ? 0.05 : -0.05));
          break;
        }
        case 'm':
        case 'M':
          if (hasTrack) useVolume.getState().toggleMute();
          break;
        case '/':
          e.preventDefault();
          p.setNowPlayingOpen(false);
          navigate('/search');
          break;
        case 'Escape':
          if (p.nowPlayingOpen && !p.queueOpen) p.setNowPlayingOpen(false);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);
}
