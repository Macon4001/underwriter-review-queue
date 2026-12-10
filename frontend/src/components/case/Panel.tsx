export function Panel({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-line bg-surface" aria-label={title}>
      <div className="flex items-baseline gap-3 border-b border-line px-4 py-2.5">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {aside && <div className="ml-auto text-[11px] text-ink-3">{aside}</div>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}
