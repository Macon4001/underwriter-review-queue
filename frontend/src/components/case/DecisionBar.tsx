"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { REASON_REQUIRED, type CaseDetail, type DecisionAction } from "@uwq/shared";
import { recordDecision } from "@/lib/client-api";
import { formatDateTime, formatGbp } from "@/lib/format";
import { ROLE_LABEL, setUnderwriterRole, useUnderwriter, useUnderwriterRole } from "@/lib/underwriter";

const FINAL = new Set(["approved", "declined"]);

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

  // The form and documents disagree: the price may be wrong, so approval waits until each is settled.
  const blocked = detail.conflictCount > 0;
  const blockedWhy = blocked ? "The documents disagree with the form. Resolve each conflict in Documents first." : undefined;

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
            {blocked ? (
              <a href="#documents" className="font-semibold text-high underline underline-offset-2">
                ⚠ Resolve {detail.conflictCount} document conflict{detail.conflictCount === 1 ? "" : "s"} to approve
              </a>
            ) : (
              detail.missingDocuments.length > 0 && <span className="font-medium text-ink"> Documents missing.</span>
            )}
          </p>
          <ActionButton primary disabled={blocked} title={blockedWhy} onClick={() => open("approve")}>
            Approve · {formatGbp(detail.premium)}
          </ActionButton>
          <ActionButton disabled={blocked} title={blockedWhy} onClick={() => open("adjust")}>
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
        "h-9 rounded-md px-3.5 font-medium disabled:cursor-not-allowed",
        primary
          ? "bg-ink text-white hover:bg-ink/90 disabled:bg-line-strong disabled:text-ink-2"
          : "border border-line-strong bg-surface hover:bg-canvas disabled:text-ink-3 disabled:hover:bg-surface",
      )}
    >
      {children}
    </button>
  );
}
