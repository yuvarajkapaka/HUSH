import { AnimatePresence, motion } from 'motion/react';
import type { RoomMember } from '@hush/shared';
import { Avatar } from '../Avatar.tsx';

/** Everyone in the room. A soft ring pulses while that person's audio is actually playing. */
export function MemberAvatars({ members, hostId }: { members: RoomMember[]; hostId: string }) {
  return (
    <ul className="no-scrollbar flex gap-4 overflow-x-auto px-5 py-2" aria-label="People in this Jam">
      <AnimatePresence initial={false}>
        {members.map((m) => (
          <motion.li
            key={m.userId}
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: m.online ? 1 : 0.4, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.25 }}
            className="flex w-14 shrink-0 flex-col items-center"
          >
            <div className="relative">
              {m.isPlaying && (
                <motion.span
                  className="absolute inset-0 rounded-full"
                  style={{ background: m.avatarColor }}
                  initial={{ scale: 1, opacity: 0.5 }}
                  animate={{ scale: 1.45, opacity: 0 }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                  aria-hidden="true"
                />
              )}
              <Avatar name={m.name} color={m.avatarColor} size={48} className="relative" />
              {m.userId === hostId && (
                <span className="absolute -right-1 -bottom-1 rounded-full bg-text px-1.5 text-[9px] font-bold text-bg">HOST</span>
              )}
            </div>
            <span className="mt-1.5 w-full truncate text-center text-[12px] text-muted">{m.name}</span>
            <span className="sr-only">{m.isPlaying ? 'listening' : m.online ? 'connected' : 'reconnecting'}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
