import { useEffect } from 'react';
import { trackKey, type Track } from '@hush/shared';
import { useClip } from '../stores/clipStore.ts';
import { HeadphonesIcon } from './icons.tsx';

const R = 15;
const LENGTH = 2 * Math.PI * R;

/** Plays a 30-second clip of a song. While it plays, a ring fills around a stop button. */
export function ClipButton({ track }: { track: Track }) {
  const key = trackKey(track);
  const active = useClip((s) => s.key === key);
  const loading = useClip((s) => s.key === key && s.status === 'loading');
  const progress = useClip((s) => (s.key === key ? s.progress : 0));

  // The row went away (new search, another screen): so does its clip.
  useEffect(
    () => () => {
      if (useClip.getState().key === key) useClip.getState().stop();
    },
    [key],
  );

  return (
    <button
      type="button"
      aria-label={active ? `Stop the clip of ${track.title}` : `Hear a clip of ${track.title}`}
      title={active ? 'Stop clip' : 'Hear a clip'}
      onClick={() => useClip.getState().toggle(track)}
      className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors duration-200 hover:bg-white/[0.06] active:bg-card ${active ? 'text-accent' : 'text-muted hover:text-text'}`}
    >
      {active ? (
        <>
          <svg viewBox="0 0 40 40" aria-hidden="true" className={`absolute inset-0 -rotate-90 ${loading ? 'animate-spin' : ''}`}>
            <circle cx="20" cy="20" r={R} fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.22" />
            <circle
              cx="20"
              cy="20"
              r={R}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - (loading ? Math.max(0.2, progress) : progress))}
              style={{ transition: 'stroke-dashoffset 250ms linear' }}
            />
          </svg>
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2.5px] bg-current" />
        </>
      ) : (
        <HeadphonesIcon size={19} />
      )}
    </button>
  );
}
