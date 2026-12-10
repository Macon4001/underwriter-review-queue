export function QueueSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the queue" className="animate-pulse">
      <div className="mb-5 grid grid-cols-4 gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-[68px] rounded-lg border border-line bg-surface" />
        ))}
      </div>
      <div className="mb-3 h-9 w-full rounded-md bg-line/60" />
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="flex h-11 items-center gap-6 border-b border-line px-4 last:border-0">
            <div className="h-3 w-40 rounded bg-line" />
            <div className="h-3 w-20 rounded bg-line" />
            <div className="h-3 w-12 rounded bg-line" />
            <div className="ml-auto h-3 w-24 rounded bg-line" />
          </div>
        ))}
      </div>
    </div>
  );
}
