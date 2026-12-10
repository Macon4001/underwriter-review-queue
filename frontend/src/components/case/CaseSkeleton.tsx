export function CaseSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the case" className="animate-pulse">
      <div className="mb-4 h-4 w-20 rounded bg-line" />
      <div className="mb-5 h-[120px] rounded-lg border border-line bg-surface" />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <div className="h-[320px] rounded-lg border border-line bg-surface" />
          <div className="h-[180px] rounded-lg border border-line bg-surface" />
        </div>
        <div className="space-y-5">
          <div className="h-[300px] rounded-lg border border-line bg-surface" />
          <div className="h-[200px] rounded-lg border border-line bg-surface" />
        </div>
      </div>
    </div>
  );
}
