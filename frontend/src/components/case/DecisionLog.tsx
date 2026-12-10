import type { DecisionView, LogAction } from "@uwq/shared";
import { formatDateTime, formatGbp } from "@/lib/format";

const ACTION_LABEL: Record<LogAction, string> = {
  approve: "Approved at suggested price",
  adjust: "Approved with adjusted price",
  refer: "Referred to a senior underwriter",
  decline: "Declined",
  undo: "Approval undone, back in the queue",
};

export function DecisionLog({ decisions }: { decisions: DecisionView[] }) {
  if (decisions.length === 0) {
    return <p className="text-ink-2">No decisions yet. Every decision on this case is logged here with who, when and why.</p>;
  }
  return (
    <ol className="space-y-3">
      {decisions.map((d) => (
        <li key={d.id} className="grid grid-cols-[110px_1fr] gap-3">
          <time dateTime={d.decidedAt} className="text-[12px] text-ink-3 tabular-nums">
            {formatDateTime(d.decidedAt)}
          </time>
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
        </li>
      ))}
    </ol>
  );
}
