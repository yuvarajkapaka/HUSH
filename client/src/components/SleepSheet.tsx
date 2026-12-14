import { useEffect, useState } from 'react';
import { useSleep } from '../stores/sleepStore.ts';
import { BottomSheet } from './BottomSheet.tsx';
import { CheckIcon } from './icons.tsx';

const OPTIONS = [15, 30, 45, 60, 90];

export function minutesLeft(endsAt: number | null): number | null {
  return endsAt === null ? null : Math.max(1, Math.ceil((endsAt - Date.now()) / 60_000));
}

export function SleepSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { endsAt, endOfSong } = useSleep();
  const [, tick] = useState(0);
  // Keep the countdown fresh while the sheet is open.
  useEffect(() => {
    if (!open || endsAt === null) return;
    const id = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, [open, endsAt]);

  const left = minutesLeft(endsAt);
  const pick = (fn: () => void) => {
    fn();
    onClose();
  };
  const row = (label: string, active: boolean, onClick: () => void) => (
    <li key={label}>
      <button
        type="button"
        onClick={onClick}
        className={`flex h-12 w-full items-center justify-between rounded-[12px] px-4 text-left text-[15px] active:bg-card-hi ${active ? 'text-accent' : 'text-text'}`}
      >
        {label}
        {active && <CheckIcon size={18} />}
      </button>
    </li>
  );

  return (
    <BottomSheet open={open} onClose={onClose} label="Sleep timer">
      <div className="px-3 pb-4">
        <h2 className="px-2 text-[20px] font-semibold">Sleep timer</h2>
        <p className="mt-1 mb-3 px-2 text-[13px] text-muted">
          {left !== null
            ? `Music fades out in ${left} min.`
            : endOfSong
              ? 'Music stops when this song ends.'
              : 'Fade the music out and pause, on this device only.'}
        </p>
        <ul>
          {OPTIONS.map((m) => row(`${m} minutes`, false, () => pick(() => useSleep.getState().start(m))))}
          {row('End of this song', endOfSong, () => pick(() => useSleep.getState().stopAtEndOfSong()))}
          {(left !== null || endOfSong) && row('Turn off', false, () => pick(() => useSleep.getState().cancel()))}
        </ul>
      </div>
    </BottomSheet>
  );
}
