import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ROOM_CODE_RE } from '@hush/shared';
import { EmptyState } from '../components/EmptyState.tsx';
import { ChevronLeftIcon, JamIcon, ShareIcon } from '../components/icons.tsx';
import { JamChat } from '../components/jam/JamChat.tsx';
import { JamCode } from '../components/jam/JamCode.tsx';
import { JamNowPlaying } from '../components/jam/JamNowPlaying.tsx';
import { JamQueue } from '../components/jam/JamQueue.tsx';
import { MemberAvatars } from '../components/jam/MemberAvatars.tsx';
import { ReactionBar } from '../components/jam/ReactionBar.tsx';
import { ShareSheet } from '../components/jam/ShareSheet.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { TrackListSkeleton } from '../components/Skeleton.tsx';
import { materialize, spring } from '../lib/motion.ts';
import { useJam } from '../stores/jamStore.ts';
import { useUser } from '../stores/userStore.ts';

type Tab = 'queue' | 'chat';

export function JamRoom() {
  const { code = '' } = useParams();
  const upper = code.toUpperCase();
  const navigate = useNavigate();
  const room = useJam((s) => s.room);
  const status = useJam((s) => s.status);
  const error = useJam((s) => s.error);
  const needsGesture = useJam((s) => s.needsGesture);
  const me = useUser((s) => s.user?.id);
  const [tab, setTab] = useState<Tab>('queue');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (ROOM_CODE_RE.test(upper)) void useJam.getState().join(upper);
  }, [upper]);

  if (!ROOM_CODE_RE.test(upper)) return <EmptyState icon={<JamIcon />} title="That's not a Jam code" body="Codes are six letters, like KQXMRT." />;

  if (status === 'error' && room?.code !== upper) {
    return (
      <EmptyState
        icon={<JamIcon />}
        title="Can't join this Jam"
        body={error ?? 'It may have ended.'}
        action={
          <button type="button" onClick={() => navigate('/jam')} className="rounded-full bg-text px-5 py-2.5 text-[14px] font-semibold text-bg">
            Start your own
          </button>
        }
      />
    );
  }

  if (!room || room.code !== upper) {
    return (
      <div className="px-5 pt-[max(env(safe-area-inset-top),20px)]">
        <div className="skeleton mb-6 h-8 w-32 rounded-full" />
        <TrackListSkeleton rows={5} />
      </div>
    );
  }

  const isHost = room.hostId === me;
  const alone = room.members.length <= 1;

  return (
    <div className="relative pt-[max(env(safe-area-inset-top),12px)]">
      <header className="flex items-center justify-between px-3">
        <button type="button" aria-label="Back" onClick={() => navigate('/jam')} className="grid h-11 w-11 place-items-center">
          <ChevronLeftIcon size={26} />
        </button>
        <button
          type="button"
          onClick={() => setSharing(true)}
          className="flex items-center gap-2 rounded-full bg-card px-4 py-2"
          aria-label={`Room code ${room.code}. Invite friends`}
        >
          <span className="font-display text-[16px] font-semibold tracking-[0.25em]">{room.code}</span>
          <ShareIcon size={16} className="text-muted" />
        </button>
        <button
          type="button"
          onClick={() => {
            useJam.getState().leave();
            navigate('/jam');
          }}
          className="h-11 px-3 text-[14px] font-medium text-muted"
        >
          Leave
        </button>
      </header>

      {/* popLayout: a leaving card steps out of the flow at once, so the room glides up while it fades. */}
      <AnimatePresence initial={true} mode="popLayout">
        {alone && (
          <motion.section
            key="invite"
            variants={materialize}
            initial="hidden"
            animate="show"
            exit="exit"
            aria-label="Invite friends"
            className="relative mx-5 mt-4 overflow-hidden rounded-[22px] bg-card px-5 pt-6 pb-5 text-center"
          >
            <span
              className="pointer-events-none absolute inset-0"
              style={{ background: 'radial-gradient(90% 80% at 50% 0%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 70%)' }}
            />
            <div className="relative">
              <p className="text-[13px] font-medium tracking-wide text-muted uppercase">Your Jam code</p>
              <div className="mt-4 flex justify-center">
                <JamCode code={room.code} />
              </div>
              <button
                type="button"
                onClick={() => setSharing(true)}
                className="press mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-text px-5 text-[15px] font-semibold text-bg"
              >
                <ShareIcon size={17} />
                Invite friends
              </button>
              <p className="mt-3 text-[13px] text-muted">Friends enter this code on their Jam tab, or scan the QR.</p>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <motion.div layout="position" transition={spring}>
      <AnimatePresence>
        {status === 'reconnecting' && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2 text-center text-[13px] text-muted">
            Reconnecting… the music will catch up.
          </motion.p>
        )}
      </AnimatePresence>

      <div className="mt-3">
        <MemberAvatars members={room.members} hostId={room.hostId} />
      </div>

      <AnimatePresence>
        {needsGesture && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            onClick={() => useJam.getState().unlockAudio()}
            className="mx-5 mb-3 w-[calc(100%-40px)] rounded-[16px] bg-accent py-3.5 text-[15px] font-semibold text-bg"
          >
            Tap to start listening
          </motion.button>
        )}
      </AnimatePresence>

      <div className="mt-2">
        <JamNowPlaying room={room} />
      </div>

      <div className="mt-4">
        <ReactionBar />
      </div>

      {isHost && (
        <div className="mx-5 mt-4 flex items-center justify-between rounded-[16px] bg-card px-4 py-3">
          <span className="text-[14px]">Who controls playback</span>
          <Segmented
            id="control-mode"
            value={room.controlMode}
            onChange={(m) => useJam.getState().setControlMode(m)}
            options={[
              { value: 'host', label: 'Me' },
              { value: 'everyone', label: 'Everyone' },
            ]}
          />
        </div>
      )}

      <div className="mt-6 mb-3 px-5">
        <Segmented
          id="jam-tab"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'queue', label: `Queue${room.queue.length ? ` · ${room.queue.length}` : ''}` },
            { value: 'chat', label: 'Chat' },
          ]}
        />
      </div>
      {tab === 'queue' ? <JamQueue room={room} /> : <JamChat />}
      </motion.div>

      <ShareSheet code={room.code} open={sharing} onClose={() => setSharing(false)} />
    </div>
  );
}
