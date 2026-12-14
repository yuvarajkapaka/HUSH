import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, ApiError } from '../api/client.ts';
import { Avatar } from '../components/Avatar.tsx';
import { PinInput } from '../components/PinInput.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { EASE_IN, materialize, spring } from '../lib/motion.ts';
import { AVATAR_COLORS, newUserId } from '../lib/user.ts';
import { useUser } from '../stores/userStore.ts';

type Mode = 'new' | 'login';

const errorText = (e: unknown, fallback: string): string =>
  e instanceof ApiError && e.status !== 500 ? e.message : e instanceof ApiError ? fallback : "Couldn't reach the server. Is it running?";

/** First open: a new account (name, PIN, colour) or log back in with name + PIN. */
export function Onboarding() {
  const [mode, setMode] = useState<Mode>('new');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [color, setColor] = useState(AVATAR_COLORS[0] as string);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setUser = useUser((s) => s.setUser);

  const trimmed = name.trim();
  const ready = trimmed.length > 0 && /^\d{4,6}$/.test(pin) && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const user =
        mode === 'new'
          ? await api.register({ id: newUserId(), name: trimmed, avatarColor: color, pin })
          : await api.login(trimmed, pin);
      setUser(user);
    } catch (err) {
      setError(errorText(err, 'Something went wrong. Try again.'));
      setBusy(false);
    }
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
    setPin('');
  };

  return (
    <div className="relative mx-auto flex min-h-full max-w-[440px] flex-col justify-center px-7 py-12">
      <div
        className="pointer-events-none absolute inset-0 -z-10 transition-[background] duration-500"
        style={{ background: `radial-gradient(90% 55% at 50% 15%, ${mode === 'new' ? color : '#9D8CFF'}38, transparent 70%)` }}
      />
      <motion.div variants={materialize} initial="hidden" animate="show">
        <h1 className="text-[40px] leading-tight font-semibold">Hush</h1>
        <p className="mt-2 text-[16px] text-muted">Music for you and your friends, in sync.</p>
      </motion.div>

      <motion.div variants={materialize} initial="hidden" animate="show" transition={{ delay: 0.06 }} className="mt-8">
        <Segmented
          id="onboarding-mode"
          value={mode}
          onChange={switchMode}
          options={[
            { value: 'new', label: 'New here' },
            { value: 'login', label: 'I have an account' },
          ]}
        />
      </motion.div>

      <motion.form onSubmit={submit} className="mt-7" variants={materialize} initial="hidden" animate="show" transition={{ delay: 0.1 }}>
        <div className="flex items-center gap-4">
          <Avatar name={name || '?'} color={mode === 'new' ? color : '#2A2A35'} size={56} />
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={32}
            placeholder="Your name"
            aria-label="Your name"
            autoComplete="username"
            className="h-14 min-w-0 flex-1 rounded-[14px] bg-card px-4 text-[17px] outline-none placeholder:text-muted"
          />
        </div>

        <div className="mt-5">
          <label htmlFor="pin" className="mb-2 block text-[13px] font-medium text-muted">
            {mode === 'new' ? 'Choose a PIN (4–6 digits) to log in on other phones' : 'Your PIN'}
          </label>
          <PinInput id="pin" value={pin} onChange={setPin} autoComplete={mode === 'new' ? 'new-password' : 'current-password'} />
        </div>

        <AnimatePresence initial={false} mode="popLayout">
          {mode === 'new' && (
            <motion.fieldset
              key="colours"
              className="mt-7"
              initial={{ opacity: 0, y: 6, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: spring }}
              exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_IN } }}
            >
              <legend className="mb-3 text-[13px] font-medium text-muted">Your colour</legend>
              <div className="flex flex-wrap gap-3">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={c === color}
                    onClick={() => setColor(c)}
                    className="press relative h-10 w-10 rounded-full"
                    style={{ background: c }}
                  >
                    {c === color && (
                      <motion.span layoutId="color-ring" className="absolute -inset-1 rounded-full border-2 border-text" transition={spring} />
                    )}
                  </button>
                ))}
              </div>
            </motion.fieldset>
          )}
        </AnimatePresence>

        <motion.div layout="position" transition={spring}>
          <AnimatePresence>
            {error && (
              <motion.p
                key={error}
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-6 text-[14px] text-[#ffb4a8]"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>

          <button
            type="submit"
            disabled={!ready}
            className="press mt-8 h-14 w-full rounded-full bg-text text-[16px] font-semibold text-bg transition-opacity duration-200 disabled:opacity-40"
          >
            {busy ? 'One moment…' : mode === 'new' ? 'Start listening' : 'Log in'}
          </button>
        </motion.div>
      </motion.form>
    </div>
  );
}
