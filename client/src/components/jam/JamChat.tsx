import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useJam } from '../../stores/jamStore.ts';
import { useUser } from '../../stores/userStore.ts';
import { Avatar } from '../Avatar.tsx';
import { SendIcon } from '../icons.tsx';

export function JamChat() {
  const chat = useJam((s) => s.chat);
  const me = useUser((s) => s.user?.id);
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [chat.length]);

  return (
    <div className="px-5">
      <div className="space-y-3 pb-3">
        {chat.length === 0 && <p className="py-8 text-center text-[14px] text-muted">Say hi. Messages are shared with everyone in the room.</p>}
        {chat.map((m) => {
          const mine = m.userId === me;
          return (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}
            >
              {!mine && <Avatar name={m.name} color={m.avatarColor} size={26} />}
              <div className={`max-w-[75%] rounded-[16px] px-3.5 py-2 text-[14px] leading-snug ${mine ? 'bg-text text-bg' : 'bg-card'}`}>
                {!mine && <div className="mb-0.5 text-[11px] font-semibold" style={{ color: m.avatarColor }}>{m.name}</div>}
                {/* Plain text: React escapes it, so nobody can inject markup. */}
                <span className="break-words whitespace-pre-wrap">{m.text}</span>
              </div>
            </motion.div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          useJam.getState().sendChat(text);
          setText('');
        }}
        className="flex items-center gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder="Message"
          aria-label="Chat message"
          enterKeyHint="send"
          className="h-11 min-w-0 flex-1 rounded-full bg-card px-4 text-[15px] outline-none placeholder:text-muted"
        />
        <button type="submit" aria-label="Send" disabled={!text.trim()} className="grid h-11 w-11 place-items-center rounded-full bg-text text-bg disabled:opacity-40">
          <SendIcon size={18} />
        </button>
      </form>
    </div>
  );
}
