"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { BANDS, SECTORS, type Band, type QueueItem } from "@uwq/shared";
import { BandBadge } from "@/components/BandBadge";
import { ScoreGauge } from "@/components/ScoreGauge";
import { StatusPill } from "@/components/StatusPill";
import { Toast, type ToastData } from "@/components/Toast";
import { BulkApproveDialog } from "./BulkApproveDialog";
import { SelectionBar } from "./SelectionBar";
import { bulkApprove, undoBulkApprove } from "@/lib/client-api";
import { formatAge, formatDateTime, formatGbp, formatGbpShort, formatInt } from "@/lib/format";
import { useUnderwriter } from "@/lib/underwriter";

type StatusFilter = "open" | "pending" | "referred" | "approved" | "declined" | "all";
type SortKey = "attention" | "company" | "sector" | "headcount" | "revenueGbp" | "score" | "coverLimit" | "premium" | "docs" | "createdAt";

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "open", label: "Open (pending + referred)" },
  { value: "pending", label: "Pending" },
  { value: "referred", label: "Referred" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
  { value: "all", label: "All statuses" },
];

const matchesStatus = (item: QueueItem, f: StatusFilter) =>
  f === "all" ? true : f === "open" ? item.status === "pending" || item.status === "referred" : item.status === f;

const needsThought = (i: QueueItem) =>
  i.status === "pending" &&
  (i.band === "Refer" || i.band === "High" || i.conflictCount > 0 || i.missingDocuments.length > 0);

export function QueueTable({ items }: { items: QueueItem[] }) {
  const router = useRouter();
  const underwriter = useUnderwriter();
  const [query, setQuery] = useState("");
  const [band, setBand] = useState<Band | "all">("all");
  const [status, setStatus] = useState<StatusFilter>("open");
  const [sector, setSector] = useState<string>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "attention", dir: 1 });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [cursor, setCursor] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [showSelected, setShowSelected] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [isPending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  // Selection survives filtering (as in Gmail); only cases that are still ready count.
  const selectedItems = useMemo(
    () => items.filter((i) => i.autoApproveReady && selected.has(i.id)),
    [items, selected],
  );
  const showingSelected = showSelected && selectedItems.length > 0;

  const statusFiltered = useMemo(() => items.filter((i) => matchesStatus(i, status)), [items, status]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = showingSelected ? selectedItems : statusFiltered.filter(
      (i) =>
        (band === "all" || i.band === band) &&
        (sector === "all" || i.sector === sector) &&
        (!needle || i.company.toLowerCase().includes(needle) || i.sector.toLowerCase().includes(needle)),
    );
    if (sort.key === "attention") return rows; // server order: what needs attention first
    const key = sort.key;
    const value = (i: QueueItem): number | string =>
      key === "docs" ? i.missingDocuments.length * 10 + i.conflictCount : i[key as Exclude<SortKey, "attention" | "docs">];
    return [...rows].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const cmp = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
      return cmp * sort.dir || a.id - b.id;
    });
  }, [statusFiltered, band, sector, query, sort, showingSelected, selectedItems]);

  const bandCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of statusFiltered) counts[i.band] = (counts[i.band] ?? 0) + 1;
    return counts;
  }, [statusFiltered]);

  // Two groups: cases that need a person, then routine cases that can be approved together.
  const reviewRows = visible.filter((i) => !i.autoApproveReady);
  const ready = visible.filter((i) => i.autoApproveReady);
  const ordered = [...reviewRows, ...ready];
  const selectedReady = ready.filter((i) => selected.has(i.id));
  const allReadySelected = ready.length > 0 && selectedReady.length === ready.length;
  const filtersActive = query !== "" || band !== "all" || sector !== "all" || status !== "open";

  const stats = {
    pending: items.filter((i) => i.status === "pending").length,
    needsThought: items.filter(needsThought).length,
    ready: items.filter((i) => i.autoApproveReady).length,
    referred: items.filter((i) => i.status === "referred").length,
  };

  // Keep the keyboard cursor in range as filters change.
  const activeRow = Math.min(cursor, Math.max(0, ordered.length - 1));

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Keyboard: j/k move, Enter opens, x selects a ready row, / focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, select, textarea, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && selected.size > 0) {
        setConfirming(false);
        setSelected(new Set());
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (ordered.length === 0) return;
      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const next = Math.max(0, Math.min(ordered.length - 1, activeRow + (e.key === "j" ? 1 : -1)));
        setCursor(next);
        rowRefs.current[next]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        router.push(`/cases/${ordered[activeRow].id}`);
      } else if (e.key === "x") {
        const item = ordered[activeRow];
        if (item.autoApproveReady) toggle(item.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function toggleAllReady() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const i of ready) {
        if (allReadySelected) next.delete(i.id);
        else next.add(i.id);
      }
      return next;
    });
  }

  function onSort(key: SortKey) {
    setSort((s) =>
      s.key === key
        ? s.dir === -1
          ? { key: "attention", dir: 1 }
          : { key, dir: -1 }
        : { key, dir: key === "company" || key === "sector" || key === "createdAt" ? 1 : -1 },
    );
  }

  const cases = (n: number) => `${n} case${n === 1 ? "" : "s"}`;

  /** Called by the review dialog; errors propagate so the dialog can show them. */
  async function approveIds(ids: number[]) {
    const result = await bulkApprove(ids, underwriter);
    const approved = result.approved;
    setConfirming(false);
    setShowSelected(false);
    // Cases left out in the dialog stay selected.
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of approved) next.delete(id);
      return next;
    });
    startTransition(() => router.refresh());
    const total = selectedItems.filter((i) => approved.includes(i.id)).reduce((sum, i) => sum + i.premium, 0);
    const skipped = result.skipped.length;
    setToast(
      skipped === 0
        ? {
            id: Date.now(),
            tone: "success",
            title: `${cases(approved.length)} approved`,
            description: `${formatGbp(total)} total premium, logged under ${underwriter}.`,
            onUndo: () => undoApproval(approved),
          }
        : {
            id: Date.now(),
            tone: "warning",
            title: `${approved.length} of ${ids.length} cases approved`,
            description: `${cases(skipped)} skipped: no longer auto-approve ready; a document or status changed since you selected them.`,
            onUndo: approved.length ? () => undoApproval(approved) : undefined,
          },
    );
  }

  async function undoApproval(ids: number[]) {
    try {
      const { reverted } = await undoBulkApprove(ids, underwriter);
      // Put them back in the selection so a mis-click can be fixed and re-approved.
      setSelected((prev) => new Set([...prev, ...reverted]));
      startTransition(() => router.refresh());
      setToast(
        reverted.length === ids.length
          ? {
              id: Date.now(),
              tone: "info",
              title: "Approval undone",
              description: `${cases(reverted.length)} back in the queue and selected again, ready to review.`,
            }
          : {
              id: Date.now(),
              tone: "warning",
              title: `Undid ${reverted.length} of ${ids.length} approvals`,
              description: "The rest were changed since, or the undo window passed. Check their decision logs.",
            },
      );
    } catch (err) {
      setToast({
        id: Date.now(),
        tone: "error",
        title: "Undo failed",
        description: `${err instanceof Error ? err.message : "The server did not answer"}. The cases are still approved.`,
      });
    }
  }

  const clearFilters = () => {
    setQuery("");
    setBand("all");
    setSector("all");
    setStatus("open");
  };

  function renderRow(item: QueueItem, idx: number) {
    const isSelected = item.autoApproveReady && selected.has(item.id);
    return (
      <tr
        key={item.id}
        ref={(el) => {
          rowRefs.current[idx] = el;
        }}
        onClick={() => router.push(`/cases/${item.id}`)}
        className={clsx(
          "group cursor-pointer border-b border-line last:border-0",
          isSelected
            ? "bg-select-soft shadow-[inset_3px_0_0_var(--color-select)] hover:bg-select-line/50"
            : "hover:bg-canvas",
          idx === activeRow && (isSelected ? "outline outline-1 -outline-offset-1 outline-select" : "bg-canvas shadow-[inset_2px_0_0_var(--color-ink)]"),
        )}
      >
        <td className="py-2 pl-4" onClick={(e) => e.stopPropagation()}>
          {item.autoApproveReady ? (
            <input
              type="checkbox"
              aria-label={`Select ${item.company} for bulk approval`}
              checked={isSelected}
              onChange={() => toggle(item.id)}
              className="size-3.5 accent-select"
            />
          ) : null}
        </td>
        <td className="py-2 pr-3">
          <Link
            href={`/cases/${item.id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-ink hover:underline"
          >
            {item.company}
          </Link>
          {item.status !== "pending" && (
            <span className="ml-2 align-middle">
              <StatusPill status={item.status} />
            </span>
          )}
        </td>
        <td className="py-2 pr-3 text-ink-2">{item.sector}</td>
        <td className="py-2 pr-3 text-right tabular-nums text-ink-2">{formatInt(item.headcount)}</td>
        <td className="py-2 pr-3 text-right tabular-nums text-ink-2">{formatGbpShort(item.revenueGbp)}</td>
        <td className="py-1.5 pr-3">
          <div className="flex items-center gap-2">
            <ScoreGauge score={item.score} size={40} />
            <BandBadge band={item.band} />
          </div>
        </td>
        <td className="py-2 pr-3 text-right tabular-nums text-ink-2">{formatGbpShort(item.coverLimit)}</td>
        <td className="py-2 pr-3 text-right tabular-nums">
          <div className="font-medium">{formatGbp(item.premium)}</div>
          <div className="text-[11px] text-ink-3" title="Premium per £1m of cover, so prices compare across cover limits">
            {formatGbp(Math.round(item.premium / (item.coverLimit / 1_000_000)))} per £1m
          </div>
        </td>
        <td className="py-2 pr-3">
          <DocsCell item={item} />
        </td>
        <td className="py-2 pr-4 whitespace-nowrap text-ink-2">
          <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)} suppressHydrationWarning>
            {formatAge(item.createdAt)}
          </time>
        </td>
      </tr>
    );
  }

  return (
    <div className={clsx("pb-20", isPending && "opacity-70 transition-opacity")}>
      {/* At a glance */}
      <section aria-label="Queue summary" className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pending" value={stats.pending} hint="awaiting a decision" />
        <Stat label="Needs thought" value={stats.needsThought} hint="High, Refer, conflicts or missing docs" />
        <Stat label="Auto-approve ready" value={stats.ready} hint="Low risk, complete, no conflicts" />
        <Stat label="Referred" value={stats.referred} hint="with a senior underwriter" />
      </section>

      {/* Toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Search companies</span>
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search company or sector"
            className="h-8 w-60 rounded-md border border-line-strong bg-surface px-2.5 pr-7 placeholder:text-ink-3 focus:border-ink focus:outline-none"
          />
          <kbd className="pointer-events-none absolute top-1.5 right-2 rounded border border-line px-1 text-[10px] text-ink-3">
            /
          </kbd>
        </label>

        <div role="group" aria-label="Filter by band" className="flex items-center rounded-md border border-line-strong bg-surface p-0.5">
          <FilterChip active={band === "all"} onClick={() => setBand("all")}>
            All <span className="text-ink-3">{statusFiltered.length}</span>
          </FilterChip>
          {BANDS.map((b) => (
            <FilterChip key={b} active={band === b} onClick={() => setBand(band === b ? "all" : b)}>
              {b} <span className="text-ink-3">{bandCounts[b] ?? 0}</span>
            </FilterChip>
          ))}
        </div>

        <Select label="Status" value={status} onChange={(v) => setStatus(v as StatusFilter)}>
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select label="Sector" value={sector} onChange={setSector}>
          <option value="all">All sectors</option>
          {SECTORS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        {filtersActive && (
          <button type="button" onClick={clearFilters} className="h-8 px-2 text-ink-2 underline-offset-2 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {showingSelected && (
        <div className="mb-3 flex items-center gap-3 rounded-md bg-select-soft px-3 py-2 text-select ring-1 ring-select-line">
          <span>
            Showing only the <strong>{selectedItems.length}</strong> selected case{selectedItems.length === 1 ? "" : "s"}. Other filters are paused.
          </span>
          <button type="button" onClick={() => setShowSelected(false)} className="ml-auto font-medium underline underline-offset-2">
            Show all
          </button>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full border-collapse text-left">
          <thead className="border-b border-line text-[11px] tracking-wide text-ink-3 uppercase">
            <tr>
              <th className="w-9 py-2 pl-4">
                <span className="sr-only">Select</span>
              </th>
              <SortHeader label="Company" k="company" sort={sort} onSort={onSort} />
              <SortHeader label="Sector" k="sector" sort={sort} onSort={onSort} />
              <SortHeader label="Staff" k="headcount" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Revenue" k="revenueGbp" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Risk score" k="score" sort={sort} onSort={onSort} />
              <SortHeader label="Cover" k="coverLimit" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Premium" k="premium" sort={sort} onSort={onSort} align="right" />
              <SortHeader label="Documents" k="docs" sort={sort} onSort={onSort} />
              <SortHeader label="Received" k="createdAt" sort={sort} onSort={onSort} />
            </tr>
          </thead>
          <tbody>
            {reviewRows.length > 0 && ready.length > 0 && (
              <GroupHeader>
                <td />
                <td colSpan={9} className="py-1.5 pr-4">
                  <span className="font-semibold text-ink">
                    {status === "open" || status === "pending" ? "Needs review" : "Other cases"} ({reviewRows.length})
                  </span>
                  <span className="ml-2 text-ink-3">Sorted by what needs attention first</span>
                </td>
              </GroupHeader>
            )}
            {reviewRows.map((item, i) => renderRow(item, i))}
            {ready.length > 0 && (
              <GroupHeader>
                <td className="py-1.5 pl-4">
                  <TriStateCheckbox
                    checked={allReadySelected}
                    indeterminate={selectedReady.length > 0 && !allReadySelected}
                    onChange={toggleAllReady}
                    label={allReadySelected ? "Deselect all auto-approve ready cases" : `Select all ${ready.length} auto-approve ready cases`}
                  />
                </td>
                <td colSpan={9} className="py-1.5 pr-4">
                  <button type="button" onClick={toggleAllReady} className="font-semibold text-ink hover:underline">
                    Auto-approve ready ({ready.length})
                  </button>
                  <span className="ml-2 text-ink-3">Low risk, documents complete, no conflicts</span>
                  {selectedReady.length > 0 && (
                    <span className="ml-3 font-medium text-select">{selectedReady.length} selected</span>
                  )}
                </td>
              </GroupHeader>
            )}
            {ready.map((item, i) => renderRow(item, reviewRows.length + i))}
          </tbody>
        </table>

        {visible.length === 0 && (
          <div className="px-6 py-16 text-center">
            {items.length === 0 ? (
              <>
                <p className="font-medium">The queue is empty</p>
                <p className="mt-1 text-ink-2">No applications have come in yet. Run the seed script to load demo data.</p>
              </>
            ) : status === "open" && statusFiltered.length === 0 ? (
              <>
                <p className="font-medium">Queue cleared</p>
                <p className="mt-1 text-ink-2">Every application has a decision. Nice work.</p>
              </>
            ) : (
              <>
                <p className="font-medium">No cases match these filters</p>
                <button type="button" onClick={clearFilters} className="mt-2 text-ink-2 underline underline-offset-2">
                  Clear filters
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <p className="mt-3 text-[11px] text-ink-3">
        Sorted by what needs attention first. Keys: <Kbd>j</Kbd> <Kbd>k</Kbd> move, <Kbd>Enter</Kbd> open,{" "}
        <Kbd>x</Kbd> select a ready case, <Kbd>Esc</Kbd> clear selection, <Kbd>/</Kbd> search.
      </p>

      <SelectionBar
        selected={selectedItems}
        showingSelected={showingSelected}
        onToggleShowSelected={() => setShowSelected((v) => !v)}
        onClear={() => {
          setSelected(new Set());
          setConfirming(false);
        }}
        onReview={() => setConfirming(true)}
      />

      {confirming && selectedItems.length > 0 && (
        <BulkApproveDialog items={selectedItems} onCancel={() => setConfirming(false)} onApprove={approveIds} />
      )}

      {toast && (
        <Toast
          key={toast.id}
          toast={toast}
          raised={selectedItems.length > 0}
          onDismiss={() => setToast((t) => (t?.id === toast.id ? null : t))}
        />
      )}
    </div>
  );
}

function DocsCell({ item }: { item: QueueItem }) {
  const missing = item.missingDocuments.length;
  if (missing === 0 && item.conflictCount === 0) {
    return <span className="text-ink-3">Complete</span>;
  }
  return (
    <div className="flex flex-col gap-0.5 text-[12px]">
      {missing > 0 && (
        <span className="font-medium text-ink" title={`Missing: ${item.missingDocuments.join(", ")}`}>
          {missing} missing
        </span>
      )}
      {item.conflictCount > 0 && (
        <span className="font-medium text-high">
          ⚠ {item.conflictCount} conflict{item.conflictCount === 1 ? "" : "s"}
        </span>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="text-[11px] tracking-wide text-ink-3 uppercase">{label}</div>
      <div className="mt-0.5 flex items-baseline gap-2">
        <span className="text-[22px] leading-none font-black tabular-nums">{value}</span>
        <span className="truncate text-[11px] text-ink-3">{hint}</span>
      </div>
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        "h-7 rounded px-2.5 whitespace-nowrap",
        active ? "bg-ink text-white [&_span]:text-white/60" : "text-ink-2 hover:bg-canvas",
      )}
    >
      {children}
    </button>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-md border border-line-strong bg-surface px-2 text-ink focus:border-ink focus:outline-none"
      >
        {children}
      </select>
    </label>
  );
}

function SortHeader({
  label,
  k,
  sort,
  onSort,
  align = "left",
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: 1 | -1 };
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
}) {
  const active = sort.key === k;
  return (
    <th
      className={clsx("py-2 pr-3 font-medium", align === "right" && "text-right")}
      aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
    >
      <button type="button" onClick={() => onSort(k)} className={clsx("uppercase hover:text-ink", active && "text-ink")}>
        {label}
        <span aria-hidden className="ml-0.5 inline-block w-2">
          {active ? (sort.dir === 1 ? "↑" : "↓") : ""}
        </span>
      </button>
    </th>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-surface px-1 font-mono text-[10px]">{children}</kbd>;
}

function GroupHeader({ children }: { children: React.ReactNode }) {
  return <tr className="border-b border-line bg-canvas/70 text-[12px]">{children}</tr>;
}

/** Checkbox with a "some selected" state, as in Gmail's select-all. */
function TriStateCheckbox({
  checked,
  indeterminate,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={onChange}
      className="size-3.5 accent-select"
    />
  );
}
