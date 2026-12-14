import { useState } from 'react';
import { motion } from 'motion/react';

/** Inline "name your playlist" field — no browser prompt dialogs. */
export function NewPlaylistForm({ onCreate, onCancel }: { onCreate: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <motion.form
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        try {
          await onCreate(name.trim());
        } finally {
          setBusy(false);
        }
      }}
      className="flex items-center gap-2 px-1 py-2"
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={60}
        placeholder="Playlist name"
        aria-label="Playlist name"
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        className="h-11 min-w-0 flex-1 rounded-[12px] bg-card-hi px-3.5 text-[15px] outline-none placeholder:text-muted"
      />
      <button type="submit" disabled={!name.trim() || busy} className="h-11 rounded-full bg-text px-4 text-[14px] font-semibold text-bg disabled:opacity-40">
        Create
      </button>
    </motion.form>
  );
}
