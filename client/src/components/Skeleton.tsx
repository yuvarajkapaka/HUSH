export function TrackRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-1 py-2" aria-hidden="true">
      <div className="skeleton h-12 w-12 shrink-0 rounded-[10px]" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-3.5 w-3/5 rounded-full" />
        <div className="skeleton h-3 w-2/5 rounded-full" />
      </div>
    </div>
  );
}

export function TrackListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <TrackRowSkeleton key={i} />
      ))}
    </div>
  );
}

export function CardRowSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="flex gap-4 overflow-hidden" aria-hidden="true">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="w-36 shrink-0 space-y-2.5">
          <div className="skeleton aspect-square w-full rounded-[16px]" />
          <div className="skeleton h-3.5 w-4/5 rounded-full" />
          <div className="skeleton h-3 w-1/2 rounded-full" />
        </div>
      ))}
    </div>
  );
}
