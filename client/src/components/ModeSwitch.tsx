import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { springQuick } from '../lib/motion.ts';
import { useJam } from '../stores/jamStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { HeadphonesIcon, JamIcon } from './icons.tsx';

/**
 * Solo or Jam, always one tap away. Solo is the default: your own queue on your own device.
 * Picking Solo while in a Jam leaves it (the others keep listening); picking Jam opens the Jam
 * you're in, or the page to start or join one.
 */
export function ModeSwitch({ id, className = '' }: { id: string; className?: string }) {
  const room = useJam((s) => s.room);
  const navigate = useNavigate();
  const mode = room ? 'jam' : 'solo';

  const pick = (next: 'solo' | 'jam') => {
    if (next === 'jam') return navigate(room ? `/jam/${room.code}` : '/jam');
    if (!room) return;
    useJam.getState().leave();
    useUi.getState().showToast('Back to solo. The Jam keeps going without you.');
  };

  return (
    <div role="radiogroup" aria-label="Listening mode" className={`relative flex rounded-full bg-white/[0.07] p-1 ${className}`}>
      {(['solo', 'jam'] as const).map((m) => {
        const on = mode === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => pick(m)}
            className={`relative flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-200 ${on ? 'text-bg' : 'text-muted hover:text-text'}`}
          >
            {on && <motion.span layoutId={`mode-pill-${id}`} className="absolute inset-0 rounded-full bg-text" transition={springQuick} />}
            <span className="relative">{m === 'solo' ? <HeadphonesIcon size={15} /> : <JamIcon size={15} />}</span>
            <span className="relative whitespace-nowrap">{m === 'solo' ? 'Solo' : room ? `Jam · ${room.code}` : 'Jam'}</span>
          </button>
        );
      })}
    </div>
  );
}
