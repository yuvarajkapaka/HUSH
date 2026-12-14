import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, ApiError } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { EASE_IN, spring } from '../lib/motion.ts';
import { forgetUser } from '../lib/user.ts';
import { useJam } from '../stores/jamStore.ts';
import { useUi } from '../stores/uiStore.ts';
import { useUser } from '../stores/userStore.ts';
import { Avatar } from './Avatar.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { CheckIcon } from './icons.tsx';
import { PinInput } from './PinInput.tsx';

/** Your account: add or change the PIN that lets you log in elsewhere, or log out of this device. */
export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const user = useUser((s) => s.user);
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const showForm = !user.hasPin || editing;
  const close = () => {
    setEditing(false);
    setPin('');
    setError(null);
    onClose();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const fresh = await api.setPin(pin);
      useUser.getState().setUser({ ...user, hasPin: fresh.hasPin });
      useUi.getState().showToast(user.hasPin ? 'PIN changed' : 'PIN set. You can log in on any phone now.');
      setEditing(false);
      setPin('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  const logOut = () => {
    useJam.getState().leave();
    audioEngine.pause();
    forgetUser();
    location.assign('/');
  };

  return (
    <BottomSheet open={open} onClose={close} label="Your account">
      <div className="px-6 pb-4">
        <div className="flex items-center gap-4">
          <Avatar name={user.name} color={user.avatarColor} size={52} />
          <div className="min-w-0">
            <div className="truncate text-[20px] font-semibold">{user.name}</div>
            <div className="flex items-center gap-1.5 text-[13px] text-muted">
              {user.hasPin ? (
                <>
                  <CheckIcon size={14} className="text-accent" /> PIN set: log in on any phone with your name and PIN
                </>
              ) : (
                'No PIN yet: this account lives on this device only'
              )}
            </div>
          </div>
        </div>

        <AnimatePresence initial={false} mode="popLayout">
          {showForm ? (
            <motion.form
              key="form"
              onSubmit={save}
              className="mt-6"
              initial={{ opacity: 0, y: 6, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: spring }}
              exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_IN } }}
            >
              <label htmlFor="account-pin" className="mb-2 block text-[14px] font-medium">
                {user.hasPin ? 'New PIN' : 'Add a PIN (4–6 digits)'}
              </label>
              {!user.hasPin && (
                <p className="mb-3 text-[13px] text-muted">Then you can log in on another phone, or after reinstalling, and your likes and playlists come with you.</p>
              )}
              <PinInput id="account-pin" value={pin} onChange={setPin} autoComplete="new-password" autoFocus />
              {error && (
                <p role="alert" className="mt-3 text-[14px] text-[#ffb4a8]">
                  {error}
                </p>
              )}
              <div className="mt-4 flex gap-3">
                {user.hasPin && (
                  <button type="button" onClick={() => setEditing(false)} className="press h-12 flex-1 rounded-full bg-card-hi text-[15px] font-medium">
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!/^\d{4,6}$/.test(pin) || busy}
                  className="press h-12 flex-1 rounded-full bg-text text-[15px] font-semibold text-bg transition-opacity disabled:opacity-40"
                >
                  {busy ? 'Saving…' : 'Save PIN'}
                </button>
              </div>
            </motion.form>
          ) : (
            <motion.div
              key="actions"
              className="mt-6 flex flex-col gap-3"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: spring }}
              exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_IN } }}
            >
              <button type="button" onClick={() => setEditing(true)} className="press h-12 rounded-full bg-card-hi text-[15px] font-medium">
                Change PIN
              </button>
              <button type="button" onClick={logOut} className="press h-12 rounded-full text-[15px] font-medium text-[#ffb4a8]">
                Log out of this device
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </BottomSheet>
  );
}
