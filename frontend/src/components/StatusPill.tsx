import clsx from "clsx";
import type { ApplicationStatus } from "@uwq/shared";

const LABEL: Record<ApplicationStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  referred: "Referred",
  declined: "Declined",
};

/** Status is neutral (colour is reserved for risk); a glyph distinguishes states. */
const GLYPH: Record<ApplicationStatus, string> = {
  pending: "○",
  approved: "✓",
  referred: "↗",
  declined: "✕",
};

export function StatusPill({ status }: { status: ApplicationStatus }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium",
        status === "pending" ? "text-ink-2" : "bg-canvas text-ink ring-1 ring-line",
      )}
    >
      <span aria-hidden>{GLYPH[status]}</span>
      {LABEL[status]}
    </span>
  );
}
