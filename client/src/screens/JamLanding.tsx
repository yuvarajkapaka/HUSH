import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { JamIcon } from '../components/icons.tsx';
import { useJam } from '../stores/jamStore.ts';

const ease = [0.22, 1, 0.36, 1] as const;

export function JamLanding() {
  const navigate = useNavigate();
  const room = useJam((s) => s.room);
  const status = useJam((s) => s.status);
  const error = useJam((s) => s.error);
  const [code, setCode] = useState('');

  const start = async () => {
    const c = await useJam.getState().create();
    if (c) navigate(`/jam/${c}`);
  };

  return (
    <div className="px-5 pt-[max(env(safe-area-inset-top),20px)]">
      <h1 className="text-[28px] font-semibold">Jam</h1>
      <p className="mt-1 text-[15px] leading-relaxed text-muted">Listen together, in sync. Everyone hears the same second of the same song.</p>

      {room && (
        <button
          type="button"
          onClick={() => navigate(`/jam/${room.code}`)}
          className="mt-6 flex w-full items-center justify-between rounded-[16px] bg-card p-4 text-left"
        >
          <div>
            <div className="text-[13px] text-muted">You're in a Jam</div>
            <div className="font-display text-[20px] font-semibold tracking-[0.2em]">{room.code}</div>
          </div>
          <span className="rounded-full bg-text px-4 py-2 text-[14px] font-semibold text-bg">Open</span>
        </button>
      )}

      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease }} className="mt-8 space-y-4">
        <button
          type="button"
          onClick={start}
          disabled={status === 'connecting'}
          className="relative flex w-full items-center gap-4 overflow-hidden rounded-[16px] bg-card p-5 text-left disabled:opacity-60"
        >
          <span className="pointer-events-none absolute inset-0 opacity-60" style={{ background: 'radial-gradient(80% 120% at 0% 0%, color-mix(in srgb, var(--accent) 35%, transparent), transparent 70%)' }} />
          <span className="relative grid h-12 w-12 place-items-center rounded-full bg-text text-bg">
            <JamIcon size={24} />
          </span>
          <span className="relative">
            <span className="block text-[17px] font-semibold">{status === 'connecting' ? 'Starting…' : 'Start a Jam'}</span>
            <span className="block text-[13px] text-muted">Get a code and a QR to share</span>
          </span>
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 6) navigate(`/jam/${code}`);
          }}
          className="rounded-[16px] bg-card p-5"
        >
          <label htmlFor="jam-code" className="text-[15px] font-semibold">
            Join with a code
          </label>
          <div className="mt-3 flex gap-2">
            <input
              id="jam-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6))}
              placeholder="ABCDEF"
              autoCapitalize="characters"
              autoComplete="off"
              className="h-12 min-w-0 flex-1 rounded-[12px] bg-card-hi px-4 font-display text-[18px] tracking-[0.3em] outline-none placeholder:tracking-[0.3em] placeholder:text-faint"
            />
            <button type="submit" disabled={code.length !== 6} className="h-12 rounded-full bg-text px-5 text-[15px] font-semibold text-bg disabled:opacity-40">
              Join
            </button>
          </div>
        </form>
        {error && status === 'error' && <p className="text-center text-[14px] text-muted">{error}</p>}
      </motion.div>
    </div>
  );
}
