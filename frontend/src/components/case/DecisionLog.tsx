import type { DecisionView, LogAction, ResolutionView } from "@uwq/shared";
import { formatDateTime, formatGbp } from "@/lib/format";
import { displayValue } from "./display";

const ACTION_LABEL: Record<LogAction, string> = {
  approve: "Approved at suggested price",
  adjust: "Approved with adjusted price",
  refer: "Referred to a senior underwriter",
  decline: "Declined",
  undo: "Approval undone, back in the queue",
};

type Entry =
  | { kind: "decision"; at: string; key: string; d: DecisionView }
  | { kind: "resolution"; at: string; key: string; r: ResolutionView };

/** Decisions and conflict resolutions on one timeline, newest first. */
export function DecisionLog({ decisions, resolutions = [] }: { decisions: DecisionView[]; resolutions?: ResolutionView[] }) {
  const entries: Entry[] = [
    ...decisions.map((d) => ({ kind: "decision" as const, at: d.decidedAt, key: `d${d.id}`, d })),
    ...resolutions.map((r) => ({ kind: "resolution" as const, at: r.resolvedAt, key: `r${r.id}`, r })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (entries.length === 0) {
    return <p className="text-ink-2">No decisions yet. Every decision on this case is logged here with who, when and why.</p>;
  }
  return (
    <ol className="space-y-3">
      {entries.map((e) => (
        <li key={e.key} className="grid grid-cols-[110px_1fr] gap-3">
          <time dateTime={e.at} className="text-[12px] text-ink-3 tabular-nums">
            {formatDateTime(e.at)}
          </time>
          {e.kind === "decision" ? <DecisionEntry d={e.d} /> : <ResolutionEntry r={e.r} />}
        </li>
      ))}
    </ol>
  );
}

function DecisionEntry({ d }: { d: DecisionView }) {
  return (
    <div>
      <p>
        <span className="font-medium">{ACTION_LABEL[d.action]}</span>
        {d.finalPremium !== null && <span className="tabular-nums"> · {formatGbp(d.finalPremium)}</span>}
        <span className="text-ink-2"> · {d.decidedBy}</span>
        {d.decidedRole === "senior" && (
          <span className="ml-1.5 rounded bg-select-soft px-1.5 py-px text-[11px] font-semibold text-select">Senior</span>
        )}
      </p>
      {d.reason && <p className="mt-0.5 text-ink-2">“{d.reason}”</p>}
    </div>
  );
}

function ResolutionEntry({ r }: { r: ResolutionView }) {
  const chosen = r.choice === "document" ? r.documentValue : r.formValue;
  return (
    <div>
      <p>
        <span className="font-medium">
          Conflict resolved: {r.label} → {displayValue(r.field, chosen)}
        </span>
        <span className="text-ink-2">
          {" "}
          ({r.choice === "document" ? `from ${r.documentName ?? "the document"}` : "kept the form value"}) · {r.resolvedBy}
        </span>
      </p>
      {r.premiumAfter !== r.premiumBefore && (
        <p className="mt-0.5 text-ink-2 tabular-nums">
          Score {r.scoreBefore} → {r.scoreAfter}, premium {formatGbp(r.premiumBefore)} → {formatGbp(r.premiumAfter)}
        </p>
      )}
      {r.note && <p className="mt-0.5 text-ink-2">“{r.note}”</p>}
    </div>
  );
}
