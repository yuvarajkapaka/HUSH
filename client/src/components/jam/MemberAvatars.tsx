import { AnimatePresence, motion } from 'motion/react';
import type { RoomMember } from '@hush/shared';
import { EASE_IN, spring } from '../../lib/motion.ts';
import { Avatar } from '../Avatar.tsx';

/** Everyone in the room. A still ring marks whoever's audio is actually playing (no looping pulse: it would never stop moving). */
export function MemberAvatars({ members, hostId }: { members: RoomMember[]; hostId: string }) {
  return (
    <ul className="no-scrollbar flex gap-4 overflow-x-auto px-5 py-2" aria-label="People in this Jam">
      <AnimatePresence initial={false}>
        {members.map((m) => (
          <motion.li
            key={m.userId}
            layout
            initial={{ opacity: 0, scale: 0.85, filter: 'blur(4px)' }}
            animate={{ opacity: m.online ? 1 : 0.4, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.16, ease: EASE_IN } }}
            transition={spring}
            className="flex w-14 shrink-0 flex-col items-center"
          >
            <div className="relative">
              <span
                className={`absolute -inset-[3px] rounded-full transition-opacity duration-300 ${m.isPlaying ? 'opacity-100' : 'opacity-0'}`}
                style={{ boxShadow: '0 0 0 2px var(--accent)' }}
                aria-hidden="true"
              />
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
