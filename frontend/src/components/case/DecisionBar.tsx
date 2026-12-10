"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { REASON_REQUIRED, type CaseDetail, type DecisionAction, type DocumentKind } from "@uwq/shared";
import { recordDecision } from "@/lib/client-api";
import { formatDateTime, formatGbp } from "@/lib/format";
import { ROLE_LABEL, setUnderwriterRole, useUnderwriter, useUnderwriterRole } from "@/lib/underwriter";

const FINAL = new Set(["approved", "declined"]);

const DOC_NAME: Record<DocumentKind, string> = {
  proposal: "proposal form",
  questionnaire: "security questionnaire",
};

/** Sticky bar: four actions, a reason when required, and a confirm step before anything is logged. */
export function DecisionBar({ detail, whatIfPremium }: { detail: CaseDetail; whatIfPremium: number | null }) {
  const router = useRouter();
  const underwriter = useUnderwriter();
  const role = useUnderwriterRole();
  const [mode, setMode] = useState<DecisionAction | null>(null);
  const [reason, setReason] = useState("");
  const [premium, setPremium] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [, startTransition] = useTransition();

  if (FINAL.has(detail.status)) {
    const last = detail.decisions[0];
    return (
      <Bar>
        <p className="flex-1 text-ink-2">
          <span className="font-medium text-ink">This case is {detail.status}</span>
          {last && (
            <>
              {last.finalPremium !== null && <> at {formatGbp(last.finalPremium)}</>} by {last.decidedBy}, {formatDateTime(last.decidedAt)}.
            </>
          )}
        </p>
      </Bar>
    );
  }

  // A referral exists because the referring underwriter is not authorised to decide.
  if (detail.status === "referred" && role !== "senior") {
    const referral = detail.decisions.find((d) => d.action === "refer");
    return (
      <Bar>
        <div className="mr-auto flex min-w-0 items-start gap-3">
          <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-select-soft font-bold text-select">
            ↗
          </span>
          <div className="min-w-0">
            <p className="font-bold text-ink">Awaiting senior decision</p>
            <p className="truncate text-[12px] text-ink-2">
              {referral ? (
                <>
                  Referred by {referral.decidedBy}, {formatDateTime(referral.decidedAt)}
                  {referral.reason && <>: “{referral.reason}”</>}
                </>
              ) : (
                "Only a senior underwriter can approve or decline this case."
              )}
            </p>
          </div>
        </div>
        <span className="text-[12px] text-ink-3">You are signed in as {ROLE_LABEL[role].toLowerCase()}.</span>
        <ActionButton onClick={() => setUnderwriterRole("senior")}>Switch to senior (demo)</ActionButton>
      </Bar>
    );
  }

  // Approval (at any price) waits until the case can be underwritten: every document in, and
  // every disagreement with the form settled. Refer and decline stay open.
  const blockers: string[] = [];
  if (detail.missingDocuments.length > 0) {
    blockers.push(`Upload the ${detail.missingDocuments.map((k) => DOC_NAME[k]).join(" and ")}`);
  }
  if (detail.conflictCount > 0) {
    blockers.push(`Resolve ${detail.conflictCount} document conflict${detail.conflictCount === 1 ? "" : "s"}`);
  }
  const blocked = blockers.length > 0;
  const blockedWhy = blocked ? `Approval blocked: ${blockers.join("; ")}.` : undefined;

  const open = (action: DecisionAction) => {
    setError(null);
    setMode(action);
    setReason("");
    setPremium(action === "adjust" ? String(whatIfPremium ?? detail.premium) : "");
  };

  const needsReason = mode !== null && REASON_REQUIRED.includes(mode);
  const reasonOk = !needsReason || reason.trim().length >= 5;
  const premiumValue = Number(premium.replace(/[£,\s]/g, ""));
  const premiumOk = mode !== "adjust" || (Number.isInteger(premiumValue) && premiumValue > 0);

  async function submit() {
    if (!mode || !reasonOk || !premiumOk) return;
    setSubmitting(true);
    setError(null);
    try {
      await recordDecision(detail.id, {
        action: mode,
        reason: reason.trim() || undefined,
        adjustedPremium: mode === "adjust" ? premiumValue : undefined,
        decidedBy: underwriter,
        decidedRole: role,
      });
      setMode(null);
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the decision");
    } finally {
      setSubmitting(false);
    }
  }

  const summary: Record<DecisionAction, string> = {
    approve: `Approve at the suggested ${formatGbp(detail.premium)}`,
    adjust: `Approve at ${premiumOk && premium ? formatGbp(premiumValue) : "an adjusted price"}`,
    refer: "Refer to a senior underwriter",
    decline: "Decline this application",
  };

  return (
    <Bar>
      {mode === null ? (
        <>
          <p className="mr-auto text-ink-2">
            {detail.status === "referred" ? "Referred case: you are deciding as senior underwriter." : "Decide this case."}{" "}
            {blocked && (
              <a href="#documents" className="font-semibold text-high underline underline-offset-2">
                ⚠ {blockers.join(" and ")} to approve
              </a>
            )}
          </p>
          <ActionButton primary disabled={blocked} title={blockedWhy} onClick={() => open("approve")}>
            {blocked && <LockIcon />}
            Approve · {formatGbp(detail.premium)}
          </ActionButton>
          <ActionButton disabled={blocked} title={blockedWhy} onClick={() => open("adjust")}>
            {blocked && <LockIcon />}
            Approve, adjust price
          </ActionButton>
          {detail.status !== "referred" && <ActionButton onClick={() => open("refer")}>Refer</ActionButton>}
          <ActionButton onClick={() => open("decline")}>Decline</ActionButton>
        </>
      ) : (
        <form
          className="flex w-full flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="min-w-[200px]">
            <div className="text-[11px] tracking-wide text-ink-3 uppercase">Confirm decision</div>
            <div className="font-semibold">{summary[mode]}</div>
            {mode === "approve" && whatIfPremium !== null && (
              <div className="text-[11px] text-ink-3">The what-if is not applied. Use “adjust price” to charge {formatGbp(whatIfPremium)}.</div>
            )}
          </div>

          {mode === "adjust" && (
            <label className="flex flex-col">
              <span className="text-[11px] text-ink-2">Premium (GBP)</span>
              <input
                autoFocus
                inputMode="numeric"
                value={premium}
                onChange={(e) => setPremium(e.target.value)}
                aria-invalid={!premiumOk}
                className="h-8 w-32 rounded-md border border-line-strong px-2 tabular-nums focus:border-ink focus:outline-none"
              />
            </label>
          )}

          {(needsReason || mode === "refer") && (
            <label className="flex min-w-[260px] flex-1 flex-col">
              <span className="text-[11px] text-ink-2">
                Reason {needsReason ? <span className="text-refer">(required)</span> : "(optional)"}
              </span>
              <input
                autoFocus={mode !== "adjust"}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  mode === "decline"
                    ? "e.g. Ransomware incident last quarter; outside appetite"
                    : mode === "adjust"
                      ? "e.g. Matched comparable median; MFA roll-out confirmed by broker"
                      : "What should the senior underwriter look at?"
                }
                className="h-8 rounded-md border border-line-strong px-2 focus:border-ink focus:outline-none"
              />
            </label>
          )}

          <div className="ml-auto flex items-center gap-2">
            {error && (
              <span role="alert" className="text-[12px] text-refer">
                {error}
              </span>
            )}
            <ActionButton onClick={() => setMode(null)}>Cancel</ActionButton>
            <button
              type="submit"
              disabled={submitting || !reasonOk || !premiumOk}
              className={clsx(
                "h-9 rounded-md px-4 font-medium text-white disabled:cursor-not-allowed disabled:opacity-40",
                mode === "decline" ? "bg-refer" : "bg-ink",
              )}
            >
              {submitting ? "Saving…" : `Confirm ${mode === "adjust" ? "approval" : mode}`}
            </button>
          </div>
        </form>
      )}
    </Bar>
  );
}

function Bar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line-strong bg-surface/95 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-[1400px] flex-wrap items-center gap-2 px-6 py-3">{children}</div>
    </div>
  );
}

function ActionButton({
  children,
  onClick,
  primary = false,
  disabled = false,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={clsx(
        "inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 font-medium",
        // Disabled must look disabled: same flat grey for both approve buttons, dashed edge, lock icon.
        "disabled:cursor-not-allowed disabled:border disabled:border-dashed disabled:border-line-strong disabled:bg-canvas disabled:text-ink-3",
        primary ? "bg-ink text-white enabled:hover:bg-ink/90" : "border border-line-strong bg-surface enabled:hover:bg-canvas",
      )}
    >
      {children}
    </button>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" className="shrink-0">
      <rect x="2" y="5.5" width="8" height="5.5" rx="1" fill="currentColor" />
      <path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
