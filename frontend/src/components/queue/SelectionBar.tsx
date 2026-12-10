"use client";

import clsx from "clsx";
import type { QueueItem } from "@uwq/shared";
import { formatGbp } from "@/lib/format";

/**
 * Sticky bar that appears as soon as anything is selected, wherever the
 * page is scrolled: what is selected, what it costs, and the next step.
 */
export function SelectionBar({
  selected,
  showingSelected,
  onToggleShowSelected,
  onClear,
  onReview,
  children,
}: {
  selected: QueueItem[];
  showingSelected: boolean;
  onToggleShowSelected: () => void;
  onClear: () => void;
  onReview: () => void;
  /** Replaces the default actions, e.g. with a confirmation step. */
  children?: React.ReactNode;
}) {
  const count = selected.length;
  const total = selected.reduce((s, i) => s + i.premium, 0);
  const allRoutine = selected.every(
    (i) => i.band === "Low" && i.missingDocuments.length === 0 && i.conflictCount === 0,
  );

  return (
    <div
      role="region"
      aria-label="Selected cases"
      className={clsx(
        "fixed inset-x-0 bottom-0 z-20 border-t border-select-line bg-surface/95 shadow-[0_-6px_20px_rgba(0,0,0,0.06)] backdrop-blur transition-transform duration-200",
        count > 0 ? "translate-y-0" : "pointer-events-none translate-y-full",
      )}
    >
      <div className="mx-auto flex min-h-14 max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2 px-6 py-2.5">
        <p className="mr-auto flex flex-wrap items-center gap-x-2 text-ink-2" aria-live="polite">
          <span className="grid h-6 min-w-6 place-items-center rounded-full bg-select px-1.5 text-[12px] font-semibold text-white tabular-nums">
            {count}
          </span>
          <span className="font-medium text-ink">selected</span>
          <Dot />
          <span>
            <strong className="text-ink tabular-nums">{formatGbp(total)}</strong> total premium
          </span>
          <Dot />
          <span>{allRoutine ? "all Low risk, documents complete" : "includes cases that need review"}</span>
        </p>

        {children ?? (
          <div className="flex items-center gap-2">
            <BarButton onClick={onToggleShowSelected} pressed={showingSelected}>
              {showingSelected ? "Show all" : "Show selected"}
            </BarButton>
            <BarButton onClick={onClear}>Clear</BarButton>
            <button
              type="button"
              onClick={onReview}
              className="h-9 rounded-md bg-ink px-4 font-medium text-white hover:bg-ink/90"
            >
              Review and approve
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Dot() {
  return (
    <span aria-hidden className="text-ink-3">
      ·
    </span>
  );
}

export function BarButton({
  children,
  onClick,
  pressed,
}: {
  children: React.ReactNode;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={clsx(
        "h-9 rounded-md border px-3 font-medium",
        pressed ? "border-select bg-select-soft text-select" : "border-line-strong bg-surface hover:bg-canvas",
      )}
    >
      {children}
    </button>
  );
}
