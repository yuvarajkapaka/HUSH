import { useNavigate } from 'react-router-dom';
import { Reorder, useDragControls } from 'motion/react';
import type { QueueItem, RoomState } from '@hush/shared';
import { useJam } from '../../stores/jamStore.ts';
import { usePlayer } from '../../stores/playerStore.ts';
import { useUser } from '../../stores/userStore.ts';
import { Artwork } from '../Artwork.tsx';
import { EmptyState } from '../EmptyState.tsx';
import { CloseIcon, GripIcon, PlusIcon, QueueIcon } from '../icons.tsx';

/** The shared queue. Controllers can drag to reorder; anyone can remove what they added. */
export function JamQueue({ room }: { room: RoomState }) {
  const navigate = useNavigate();
  const me = useUser((s) => s.user?.id);
  const canControl = useJam((s) => s.canControl());
  const queue = usePlayer((s) => s.queue).slice(1);
  // Map optimistic player-store order back to room items.
  const byId = new Map(room.queue.map((q) => [q.id, q]));
  const items = queue.map((e) => byId.get(e.uid)).filter((q): q is QueueItem => !!q);
  const nameOf = (id: string) => room.members.find((m) => m.userId === id)?.name ?? 'Someone';

  const addButton = (
    <button
      type="button"
      onClick={() => navigate('/search')}
      className="flex w-full items-center justify-center gap-2 rounded-[14px] bg-card py-3 text-[14px] font-medium"
    >
      <PlusIcon size={18} /> Add songs
    </button>
  );

  if (!items.length) {
    return (
      <div className="px-5">
        <EmptyState icon={<QueueIcon />} title="Queue is empty" body="Anyone can add songs. Search and tap one to queue it." />
        {addButton}
      </div>
    );
  }

  return (
    <div className="px-5">
      <Reorder.Group
        axis="y"
        values={items}
        onReorder={(next: QueueItem[]) => {
          const entries = next.map((q) => ({ uid: q.id, track: q.track }));
          usePlayer.getState().reorderUpcoming(entries);
        }}
        className="mb-4 space-y-1.5"
      >
        {items.map((q) => (
          <JamQueueRow
            key={q.id}
            item={q}
            addedBy={nameOf(q.addedBy)}
            draggable={canControl}
            removable={canControl || q.addedBy === me}
          />
        ))}
      </Reorder.Group>
      {addButton}
    </div>
  );
}

function JamQueueRow({ item, addedBy, draggable, removable }: { item: QueueItem; addedBy: string; draggable: boolean; removable: boolean }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-3 rounded-[12px] bg-card py-1.5 pr-1 pl-2"
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(0,0,0,0.45)', zIndex: 1 }}
    >
      <Artwork url={item.track.thumbnailUrl} size={120} className="h-10 w-10 shrink-0" rounded="rounded-[8px]" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px]">{item.track.title}</div>
        <div className="truncate text-[12px] text-muted">
          {item.track.artist} · {addedBy}
        </div>
      </div>
      {removable && (
        <button type="button" aria-label={`Remove ${item.track.title}`} onClick={() => usePlayer.getState().removeFromQueue(item.id)} className="grid h-10 w-9 place-items-center text-faint">
          <CloseIcon size={18} />
        </button>
      )}
      {draggable && (
        <span aria-label="Drag to reorder" onPointerDown={(e) => controls.start(e)} className="grid h-10 w-10 cursor-grab touch-none place-items-center text-muted">
          <GripIcon size={20} />
        </span>
      )}
    </Reorder.Item>
  );
}
