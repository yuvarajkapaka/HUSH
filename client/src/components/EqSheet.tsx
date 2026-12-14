import { useState } from 'react';
import { audioEngine, EQ_BANDS, type EqSettings } from '../audio/audioEngine.ts';
import { BottomSheet } from './BottomSheet.tsx';

const PRESETS: { name: string; eq: EqSettings }[] = [
  { name: 'Flat', eq: { gains: [0, 0, 0, 0, 0], compressor: false } },
  { name: 'Bass', eq: { gains: [6, 3, 0, 0, 0], compressor: false } },
  { name: 'Vocal', eq: { gains: [-2, 0, 3, 3, 1], compressor: false } },
  { name: 'Bright', eq: { gains: [0, 0, 0, 3, 5], compressor: false } },
  { name: 'Late night', eq: { gains: [3, 1, 0, 1, 2], compressor: true } },
];

export function EqSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [eq, setEqState] = useState<EqSettings>(() => audioEngine.getEq());
  const update = (next: EqSettings) => {
    setEqState(next);
    audioEngine.setEq(next);
  };
  const same = (a: EqSettings, b: EqSettings) => a.compressor === b.compressor && a.gains.every((g, i) => g === b.gains[i]);

  return (
    <BottomSheet open={open} onClose={onClose} label="Equaliser">
      <div className="px-5 pb-4">
        <h2 className="text-[20px] font-semibold">Sound</h2>
        {!audioEngine.supportsEffects ? (
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            On iPhone and iPad, audio stays outside the effects chain so it keeps playing on the lock screen. EQ is available on Android and desktop.
          </p>
        ) : (
          <>
            <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => update(p.eq)}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-[14px] transition-colors duration-200 ${same(eq, p.eq) ? 'bg-text text-bg' : 'bg-card-hi text-muted'}`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div className="mt-6 flex h-48 justify-between px-1">
              {EQ_BANDS.map((b, i) => (
                <div key={b.freq} className="flex w-12 flex-col items-center">
                  <span className="text-[11px] text-muted tabular-nums">{(eq.gains[i] ?? 0) > 0 ? '+' : ''}{eq.gains[i] ?? 0}</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={eq.gains[i] ?? 0}
                    aria-label={`${b.label} Hz`}
                    onChange={(e) => update({ ...eq, gains: eq.gains.map((g, j) => (j === i ? Number(e.target.value) : g)) })}
                    className="eq-slider my-2 flex-1"
                  />
                  <span className="text-[11px] text-muted">{b.label}</span>
                </div>
              ))}
            </div>

            <label className="mt-6 flex items-center justify-between rounded-[14px] bg-card-hi px-4 py-3">
              <span>
                <span className="block text-[15px]">Even out volume</span>
                <span className="block text-[12px] text-muted">Compressor: softer peaks, clearer quiet parts</span>
              </span>
              <input
                type="checkbox"
                checked={eq.compressor}
                onChange={(e) => update({ ...eq, compressor: e.target.checked })}
                className="h-5 w-5 accent-[var(--accent)]"
              />
            </label>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
