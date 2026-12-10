"use client";

import clsx from "clsx";
import { useState } from "react";
import {
  scoreApplication,
  type CaseDetail,
  type DocumentKind,
  type DocumentView,
  type FactConflict,
  type ResolutionChoice,
  type ResolutionView,
  type RiskFacts,
} from "@uwq/shared";
import { BandBadge } from "@/components/BandBadge";
import { resolveConflict } from "@/lib/client-api";
import { formatDateTime, formatGbp } from "@/lib/format";
import { useUnderwriter } from "@/lib/underwriter";
import { displayValue } from "./display";

const SOURCE_LABEL: Record<DocumentKind, string> = {
  proposal: "Proposal PDF",
  questionnaire: "Questionnaire",
};

/**
 * Open disagreements between a document and the form. Each one has to be
 * settled before the case can be approved: keep the form's value, or take the
 * document's (which re-prices the case). The price impact is shown up front.
 */
export function ConflictResolver({ detail, doc, onChanged }: { detail: CaseDetail; doc: DocumentView; onChanged: () => void }) {
  return (
    <div className="border-t border-high/30 bg-high-soft/60 px-3 py-2.5">
      <p className="text-[12px] font-bold text-high">
        ⚠ {doc.conflicts.length} disagreement{doc.conflicts.length === 1 ? "" : "s"} with the proposal form. Resolve each to approve.
      </p>
      <ul className="mt-2 space-y-2">
        {doc.conflicts.map((c) => (
          <ConflictRow key={c.field} detail={detail} doc={doc} conflict={c} onChanged={onChanged} />
        ))}
      </ul>
    </div>
  );
}

function ConflictRow({
  detail,
  doc,
  conflict,
  onChanged,
}: {
  detail: CaseDetail;
  doc: DocumentView;
  conflict: FactConflict;
  onChanged: () => void;
}) {
  const underwriter = useUnderwriter();
  const [choice, setChoice] = useState<ResolutionChoice | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = { score: detail.score, band: detail.band, premium: detail.premium };
  const ifDocument = impactOf(detail, conflict);

  async function confirm() {
    if (!choice) return;
    setSaving(true);
    setError(null);
    try {
      await resolveConflict(detail.id, {
        documentId: doc.id,
        field: conflict.field,
        choice,
        note: note.trim() || undefined,
        resolvedBy: underwriter,
      });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the resolution");
      setSaving(false);
    }
  }

  return (
    <li className="rounded-md border border-line bg-surface p-2.5">
      <div className="text-[12px] font-bold text-ink">{conflict.label}</div>
      <div className="mt-1.5 grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Which value is right for ${conflict.label}?`}>
        <Option
          selected={choice === "form"}
          onSelect={() => setChoice("form")}
          source="Proposal form"
          value={displayValue(conflict.field, conflict.formValue)}
          impact={current}
          delta={0}
        />
        <Option
          selected={choice === "document"}
          onSelect={() => setChoice("document")}
          source={SOURCE_LABEL[doc.kind]}
          value={displayValue(conflict.field, conflict.documentValue)}
          impact={ifDocument ?? current}
          delta={ifDocument ? ifDocument.premium - current.premium : 0}
        />
      </div>

      {choice && (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="How did you confirm it? (optional) e.g. broker email 9 Dec"
            aria-label="Note"
            className="h-8 w-full rounded-md border border-line-strong px-2 text-[12px] focus:border-ink focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saving}
              className="h-8 rounded-md bg-ink px-3 text-[12px] font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
            >
              {saving ? "Saving…" : choice === "form" ? "Keep the form value" : `Use the ${SOURCE_LABEL[doc.kind].toLowerCase()} value`}
            </button>
            <button type="button" onClick={() => setChoice(null)} className="h-8 rounded-md px-2 text-[12px] font-medium text-ink-2 hover:text-ink">
              Cancel
            </button>
            {error && (
              <span role="alert" className="text-[12px] text-refer">
                {error}
              </span>
            )}
          </div>
        </form>
      )}
    </li>
  );
}

function Option({
  selected,
  onSelect,
  source,
  value,
  impact,
  delta,
}: {
  selected: boolean;
  onSelect: () => void;
  source: string;
  value: string;
  impact: { score: number; band: CaseDetail["band"]; premium: number };
  delta: number;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={clsx(
        "rounded-md border px-2.5 py-2 text-left transition-colors",
        selected ? "border-select bg-select-soft shadow-[inset_0_0_0_1px_var(--color-select)]" : "border-line-strong bg-surface hover:bg-canvas",
      )}
    >
      <div className="text-[11px] text-ink-3">{source} says</div>
      <div className="text-[14px] font-black text-ink">{value}</div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-2">
        <BandBadge band={impact.band} />
        <span className="tabular-nums">
          {impact.score} · {formatGbp(impact.premium)}
        </span>
        {delta !== 0 && (
          <span className={clsx("font-bold tabular-nums", delta > 0 ? "text-warning" : "text-success")}>
            {delta > 0 ? "+" : "−"}
            {formatGbp(Math.abs(delta))}
          </span>
        )}
      </div>
    </button>
  );
}

const RISK_KEYS = ["sector", "headcount", "recordsHeld", "mfa", "backupsTested", "incidents3y", "certified", "coverLimit", "excess"] as const;

/** Score and price if the document's value were taken. Null when the field does not affect price. */
function impactOf(detail: CaseDetail, conflict: FactConflict) {
  if (!(RISK_KEYS as readonly string[]).includes(conflict.field)) return null;
  const facts = Object.fromEntries(RISK_KEYS.map((k) => [k, detail[k]])) as unknown as RiskFacts;
  const result = scoreApplication({ ...facts, [conflict.field]: conflict.documentValue } as RiskFacts);
  return { score: result.score, band: result.band, premium: result.premium };
}

/** Settled disagreements for one document: what was chosen, by whom, and what it did to the price. */
export function ResolvedList({ resolutions }: { resolutions: ResolutionView[] }) {
  if (resolutions.length === 0) return null;
  return (
    <ul className="space-y-1 border-t border-line bg-success-soft/60 px-3 py-2 text-[12px]">
      {resolutions.map((r) => {
        const chosen = r.choice === "document" ? r.documentValue : r.formValue;
        return (
          <li key={r.id}>
            <span className="font-bold text-success">✓ {r.label}:</span>{" "}
            {r.choice === "document" ? "took the document's value" : "kept the form's value"}{" "}
            <strong className="text-ink">{displayValue(r.field, chosen)}</strong>
            {r.premiumAfter !== r.premiumBefore && (
              <span className="text-ink-2 tabular-nums">
                {" "}
                · score {r.scoreBefore} → {r.scoreAfter}, {formatGbp(r.premiumBefore)} → {formatGbp(r.premiumAfter)}
              </span>
            )}
            <span className="text-ink-3">
              {" "}
              · {r.resolvedBy}, {formatDateTime(r.resolvedAt)}
            </span>
            {r.note && <div className="text-ink-2">“{r.note}”</div>}
          </li>
        );
      })}
    </ul>
  );
}
