import { Reorder, useDragControls } from 'motion/react';
import { currentTrack, usePlayer, type QueueEntry, type QueueTab } from '../stores/playerStore.ts';
import { Artwork } from './Artwork.tsx';
import { EmptyState } from './EmptyState.tsx';
import { CloseIcon, GripIcon, QueueIcon } from './icons.tsx';
import { Segmented } from './Segmented.tsx';
import { SimilarList } from './SimilarList.tsx';

const TABS: { value: QueueTab; label: string }[] = [
  { value: 'queue', label: 'Up next' },
  { value: 'similar', label: 'Similar songs' },
];

/** "Up next" with drag-to-reorder (Motion Reorder), and suggestions like the current song. */
export function QueueList() {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const now = usePlayer(currentTrack);
  const tab = usePlayer((s) => s.queueTab);
  const { reorderUpcoming, jumpTo, removeFromQueue, setQueueTab } = usePlayer.getState();
  const upcoming = queue.slice(index + 1);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {now && (
        <div className="px-5 pb-3">
          <h3 className="mb-2 text-[13px] font-medium text-muted">Now playing</h3>
          <div className="flex items-center gap-3">
            <Artwork url={now.thumbnailUrl} size={120} className="h-11 w-11" rounded="rounded-[10px]" />
            <div className="min-w-0">
              <div className="truncate text-[15px] text-accent">{now.title}</div>
              <div className="truncate text-[13px] text-muted">{now.artist}</div>
            </div>
          </div>
        </div>
      )}
      <div className="px-4 pb-2">
        <Segmented id="queue-tab" options={TABS} value={tab} onChange={setQueueTab} />
      </div>
      {tab === 'similar' ? (
        <SimilarList />
      ) : upcoming.length === 0 ? (
        <EmptyState icon={<QueueIcon />} title="Queue is clear" body="When this song ends we'll keep the music going with similar songs." />
      ) : (
        <Reorder.Group
          axis="y"
          values={upcoming}
          onReorder={reorderUpcoming}
          className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-4"
        >
          {upcoming.map((e) => (
            <QueueRow key={e.uid} entry={e} onPlay={() => jumpTo(e.uid)} onRemove={() => removeFromQueue(e.uid)} />
          ))}
        </Reorder.Group>
      )}
    </div>
  );
}

function QueueRow({ entry, onPlay, onRemove }: { entry: QueueEntry; onPlay: () => void; onRemove: () => void }) {
  const controls = useDragControls();
  const t = entry.track;
  return (
    <Reorder.Item
      value={entry}
      dragListener={false}
      dragControls={controls}
      className="relative flex items-center gap-2 rounded-[12px] bg-card"
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(0,0,0,0.45)', zIndex: 1 }}
      transition={{ duration: 0.2 }}
    >
      <button type="button" onClick={onPlay} className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left">
        <Artwork url={t.thumbnailUrl} size={120} className="h-10 w-10 shrink-0" rounded="rounded-[8px]" />
        <div className="min-w-0">
          <div className="truncate text-[14px]">{t.title}</div>
          <div className="truncate text-[12px] text-muted">{t.artist}</div>
        </div>
      </button>
      <button type="button" aria-label={`Remove ${t.title} from queue`} onClick={onRemove} className="grid h-10 w-9 place-items-center text-faint">
        <CloseIcon size={18} />
      </button>
      <span
        aria-label="Drag to reorder"
        onPointerDown={(e) => controls.start(e)}
        className="grid h-10 w-10 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing"
      >
        <GripIcon size={20} />
      </span>
    </Reorder.Item>
  );
}
