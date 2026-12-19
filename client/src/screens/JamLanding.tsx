import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, type Variants } from 'motion/react';
import { materialize } from '../lib/motion.ts';
import { JamIcon } from '../components/icons.tsx';
import { useJam } from '../stores/jamStore.ts';

const cards: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } } };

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
      <h1 className="text-[28px] font-semibold lg:pt-4 lg:text-[40px]">Jam</h1>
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

      <motion.div variants={cards} initial="hidden" animate="show" className="mt-8 space-y-4">
        <motion.button
          variants={materialize}
          type="button"
          onClick={start}
          disabled={status === 'connecting'}
          className="press relative flex w-full items-center gap-4 overflow-hidden rounded-[16px] bg-card p-5 text-left disabled:opacity-60"
        >
          <span className="pointer-events-none absolute inset-0 opacity-60" style={{ background: 'radial-gradient(80% 120% at 0% 0%, color-mix(in srgb, var(--accent) 35%, transparent), transparent 70%)' }} />
          <span className="relative grid h-12 w-12 place-items-center rounded-full bg-text text-bg">
            <JamIcon size={24} />
          </span>
          <span className="relative">
            <span className="block text-[17px] font-semibold">{status === 'connecting' ? 'Starting…' : 'Start a Jam'}</span>
            <span className="block text-[13px] text-muted">Get a six-letter code and a QR to share</span>
          </span>
        </motion.button>

        <motion.form
          variants={materialize}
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
            <button type="submit" disabled={code.length !== 6} className="press h-12 rounded-full bg-text px-5 text-[15px] font-semibold text-bg transition-opacity disabled:opacity-40">
              Join
            </button>
          </div>
        </motion.form>
        {error && status === 'error' && <p className="text-center text-[14px] text-muted">{error}</p>}
      </motion.div>
    </div>
  );
}
