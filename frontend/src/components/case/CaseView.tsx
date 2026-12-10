"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { scoreApplication, type CaseDetail, type ComparablesResponse, type RiskFacts } from "@uwq/shared";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { BandBadge } from "@/components/BandBadge";
import { ScoreGauge } from "@/components/ScoreGauge";
import { StatusPill } from "@/components/StatusPill";
import { formatDateTime, formatGbp, formatGbpShort, formatInt } from "@/lib/format";
import { DecisionBar } from "./DecisionBar";
import { DecisionLog } from "./DecisionLog";
import { DocumentsPanel } from "./DocumentsPanel";
import { FactorBreakdown } from "./FactorBreakdown";
import { PriceStrip } from "./PriceStrip";
import { Panel } from "./Panel";
import { WhatIfPanel, type WhatIf } from "./WhatIfPanel";

export function CaseView({ detail, comparables }: { detail: CaseDetail; comparables: ComparablesResponse | null }) {
  const original: WhatIf = {
    coverLimit: detail.coverLimit,
    excess: detail.excess,
    mfa: detail.mfa,
    backupsTested: detail.backupsTested,
    certified: detail.certified,
  };
  const [whatIf, setWhatIf] = useState<WhatIf>(original);

  const baseFacts: RiskFacts = {
    sector: detail.sector,
    headcount: detail.headcount,
    recordsHeld: detail.recordsHeld,
    mfa: detail.mfa,
    backupsTested: detail.backupsTested,
    incidents3y: detail.incidents3y,
    certified: detail.certified,
    coverLimit: detail.coverLimit,
    excess: detail.excess,
  };
  // Same function the server used to price the case: preview and stored price cannot drift.
  const preview = useMemo(() => scoreApplication({ ...baseFacts, ...whatIf }), [whatIf]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = (Object.keys(original) as Array<keyof WhatIf>).some((k) => original[k] !== whatIf[k]);

  return (
    <div className="pb-28">
      <Link href="/" className="mb-3 inline-flex items-center gap-1 text-ink-2 hover:text-ink">
        ← Queue
      </Link>

      {/* Header: the decision at a glance */}
      <header className="mb-5 rounded-lg border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[26px] leading-tight font-black">{detail.company}</h1>
              <StatusPill status={detail.status} />
              {detail.autoApproveReady && (
                <span className="rounded bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-low ring-1 ring-line">
                  ✓ Auto-approve ready
                </span>
              )}
            </div>
            <p className="mt-1.5 text-ink-2">
              {detail.sector} · {formatInt(detail.headcount)} staff · {formatGbpShort(detail.revenueGbp)} revenue ·{" "}
              {formatInt(detail.recordsHeld)} personal records · received {formatDateTime(detail.createdAt)}
            </p>
            <p className="mt-3 max-w-3xl text-[14px] leading-6 text-ink">
              <span className="mr-1.5 rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-ink-3 uppercase ring-1 ring-line">
                Summary
              </span>
              {detail.summary}
            </p>
          </div>

          <div className="flex items-center gap-5">
            <div className="flex flex-col items-center">
              <ScoreGauge score={preview.score} size={96} label={`Risk score ${preview.score} of 100`} />
              <span className="mt-1 text-[11px] text-ink-3">Risk score</span>
            </div>
            <div className="space-y-1.5">
              <BandBadge band={preview.band} size="md" />
              <div>
                <div className="text-[11px] tracking-wide text-ink-3 uppercase">
                  {changed ? "What-if premium" : "Suggested premium"}
                </div>
                <div className="text-2xl font-semibold tracking-tight">
                  <AnimatedNumber value={preview.premium} format={(n) => formatGbp(Math.round(n))} />
                </div>
                <div className="text-[11px] text-ink-3">
                  {formatGbpShort(whatIf.coverLimit)} cover · {formatGbpShort(whatIf.excess)} excess
                </div>
              </div>
            </div>
          </div>
        </div>
        {changed && (
          <div className="mt-4 flex items-center gap-3 rounded-md bg-canvas px-3 py-2 text-ink-2">
            <span className="font-medium text-ink">What-if view.</span>
            Stored price is {formatGbp(detail.premium)} at score {detail.score}; nothing is saved until you decide.
            <button type="button" onClick={() => setWhatIf(original)} className="ml-auto font-medium text-ink underline underline-offset-2">
              Reset
            </button>
          </div>
        )}
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5">
          <Panel title="Why this score" aside={<span>Base {detail.baseScore} + factors, capped 0–100</span>}>
            <FactorBreakdown original={detail.factors} preview={preview.factors} baseScore={detail.baseScore} score={preview.score} rawScore={preview.rawScore} />
          </Panel>
          <Panel title="Price context" aside={<span>Nearest past policies, same sector band</span>}>
            {comparables ? (
              <PriceStrip comparables={comparables} suggested={detail.premium} whatIf={changed ? preview.premium : null} />
            ) : (
              <p className="text-ink-2">Comparable policies could not be loaded. The suggested price still stands on the scoring model.</p>
            )}
          </Panel>
          <Panel title="Decision log">
            <DecisionLog decisions={detail.decisions} resolutions={detail.resolutions} />
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="What-if" aside={<span>Runs the same scoring in your browser</span>}>
            <WhatIfPanel value={whatIf} original={original} onChange={setWhatIf} originalResult={{ score: detail.score, premium: detail.premium }} preview={preview} />
          </Panel>
          <div id="documents" className="scroll-mt-28">
            <Panel title="Documents">
              <DocumentsPanel detail={detail} />
            </Panel>
          </div>
        </div>
      </div>

      <DecisionBar detail={detail} whatIfPremium={changed ? preview.premium : null} />
    </div>
  );
}
