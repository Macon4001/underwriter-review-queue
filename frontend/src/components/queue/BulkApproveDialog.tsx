"use client";

import { useEffect, useRef, useState } from "react";
import type { QueueItem } from "@uwq/shared";
import { BandBadge } from "@/components/BandBadge";
import { formatGbp, formatGbpShort } from "@/lib/format";

/**
 * Last look before a costly bulk action: every case, its score, premium and
 * cover, with a checkbox to leave one out. The button says exactly what it does.
 */
export function BulkApproveDialog({
  items,
  onCancel,
  onApprove,
}: {
  items: QueueItem[];
  onCancel: () => void;
  onApprove: (ids: number[]) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [included, setIncluded] = useState<Set<number>>(() => new Set(items.map((i) => i.id)));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  const chosen = items.filter((i) => included.has(i.id));
  const total = chosen.reduce((s, i) => s + i.premium, 0);
  const n = chosen.length;
  const cases = (k: number) => `${k} case${k === 1 ? "" : "s"}`;

  const toggle = (id: number) =>
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function approve() {
    if (n === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await onApprove(chosen.map((i) => i.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk approve failed");
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="bulk-approve-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!submitting) onCancel();
      }}
      onClick={(e) => {
        // Click on the backdrop closes, like Esc.
        if (e.target === ref.current && !submitting) onCancel();
      }}
      className="m-auto w-[min(640px,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/30 backdrop:backdrop-blur-[1px]"
    >
      <div className="border-b border-line px-5 py-4">
        <h2 id="bulk-approve-title" className="text-[15px] font-semibold">
          Review before approving
        </h2>
        <p className="mt-0.5 text-ink-2">
          Each case is approved at its suggested premium and logged under your name. Untick any you are unsure about.
        </p>
      </div>

      <div className="max-h-[50vh] overflow-y-auto">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-surface text-[11px] tracking-wide text-ink-3 uppercase shadow-[0_1px_0_var(--color-line)]">
            <tr>
              <th className="w-10 py-2 pl-5">
                <span className="sr-only">Include</span>
              </th>
              <th className="py-2 pr-3 font-medium">Company</th>
              <th className="py-2 pr-3 font-medium">Score</th>
              <th className="py-2 pr-3 text-right font-medium">Cover</th>
              <th className="py-2 pr-5 text-right font-medium">Premium</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const on = included.has(item.id);
              return (
                <tr
                  key={item.id}
                  onClick={() => toggle(item.id)}
                  className={on ? "cursor-pointer border-b border-line" : "cursor-pointer border-b border-line text-ink-3"}
                >
                  <td className="py-2 pl-5">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(item.id)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Include ${item.company}`}
                      className="size-3.5 accent-select"
                    />
                  </td>
                  <td className={on ? "py-2 pr-3 font-medium" : "py-2 pr-3 line-through"}>{item.company}</td>
                  <td className="py-2 pr-3">
                    <span className="mr-2 inline-block w-5 text-right tabular-nums">{item.score}</span>
                    <BandBadge band={item.band} />
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatGbpShort(item.coverLimit)}</td>
                  <td className="py-2 pr-5 text-right font-medium tabular-nums">{formatGbp(item.premium)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-line bg-canvas/60 px-5 py-3.5">
        <p className="mr-auto" aria-live="polite">
          {n === 0 ? (
            <span className="text-ink-2">Nothing ticked.</span>
          ) : (
            <>
              Approve <strong>{cases(n)}</strong>, <strong className="tabular-nums">{formatGbp(total)}</strong> total premium.
              {n < items.length && <span className="ml-1 text-ink-3">{items.length - n} left out</span>}
            </>
          )}
        </p>
        {error && (
          <p role="alert" className="w-full text-[12px] text-refer">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="h-9 rounded-md border border-line-strong bg-surface px-3 font-medium hover:bg-canvas disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={approve}
          disabled={n === 0 || submitting}
          autoFocus
          className="h-9 rounded-md bg-ink px-4 font-medium text-white hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting ? "Approving…" : `Approve ${cases(n)}`}
        </button>
      </div>
    </dialog>
  );
}
