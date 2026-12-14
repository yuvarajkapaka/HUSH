import { useState } from 'react';
import { motion } from 'motion/react';
import { api } from '../api/client.ts';
import { AVATAR_COLORS, newUserId } from '../lib/user.ts';
import { useUser } from '../stores/userStore.ts';
import { Avatar } from '../components/Avatar.tsx';

const ease = [0.22, 1, 0.36, 1] as const;

/** First open: pick a name and a colour. No passwords — the id lives in localStorage. */
export function Onboarding() {
  const [name, setName] = useState('');
  const [color, setColor] = useState(AVATAR_COLORS[0] as string);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setUser = useUser((s) => s.setUser);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const user = await api.register({ id: newUserId(), name: trimmed, avatarColor: color });
      setUser(user);
    } catch {
      setError("Couldn't reach the server. Is it running?");
      setBusy(false);
    }
  };

  return (
    <div className="relative mx-auto flex min-h-full max-w-[440px] flex-col justify-center px-7 py-12">
      <div
        className="pointer-events-none absolute inset-0 -z-10 transition-[background] duration-500"
        style={{ background: `radial-gradient(90% 55% at 50% 15%, ${color}38, transparent 70%)` }}
      />
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
        <h1 className="text-[40px] leading-tight font-semibold">Hush</h1>
        <p className="mt-2 text-[16px] text-muted">Music for you and your friends, in sync. What should we call you?</p>
      </motion.div>

      <motion.form
        onSubmit={submit}
        className="mt-10"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.08, ease }}
      >
        <div className="flex items-center gap-4">
          <Avatar name={name || '?'} color={color} size={56} />
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={32}
            placeholder="Your name"
            aria-label="Your name"
            className="h-14 min-w-0 flex-1 rounded-[14px] bg-card px-4 text-[17px] outline-none placeholder:text-muted"
          />
        </div>

        <fieldset className="mt-8">
          <legend className="mb-3 text-[13px] font-medium text-muted">Your colour</legend>
          <div className="flex flex-wrap gap-3">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                aria-pressed={c === color}
                onClick={() => setColor(c)}
                className="relative h-10 w-10 rounded-full transition-transform duration-200 active:scale-90"
                style={{ background: c }}
              >
                {c === color && (
                  <motion.span layoutId="color-ring" className="absolute -inset-1 rounded-full border-2 border-text" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />
                )}
              </button>
            ))}
          </div>
        </fieldset>

        {error && <p className="mt-6 text-[14px] text-muted">{error}</p>}

        <button
          type="submit"
          disabled={!name.trim() || busy}
          className="mt-10 h-14 w-full rounded-full bg-text text-[16px] font-semibold text-bg transition-opacity duration-200 disabled:opacity-40"
        >
          {busy ? 'One moment…' : 'Start listening'}
        </button>
      </motion.form>
    </div>
  );
}
