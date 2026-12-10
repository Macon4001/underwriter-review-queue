"use client";

import clsx from "clsx";
import { COVER_LIMIT_OPTIONS, EXCESS_OPTIONS, SCORING, type ScoreResult } from "@uwq/shared";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { BandBadge } from "@/components/BandBadge";
import { formatGbp, formatGbpShort } from "@/lib/format";

export interface WhatIf {
  coverLimit: number;
  excess: number;
  mfa: boolean;
  backupsTested: boolean;
  certified: boolean;
}

/** Index of the option closest to a value, so off-list values still map onto a slider. */
const nearestIndex = (options: readonly number[], v: number) =>
  options.reduce((best, o, i) => (Math.abs(o - v) < Math.abs(options[best] - v) ? i : best), 0);

export function WhatIfPanel({
  value,
  original,
  onChange,
  originalResult,
  preview,
}: {
  value: WhatIf;
  original: WhatIf;
  onChange: (v: WhatIf) => void;
  originalResult: { score: number; premium: number };
  preview: ScoreResult;
}) {
  const set = <K extends keyof WhatIf>(key: K, v: WhatIf[K]) => onChange({ ...value, [key]: v });
  const coverIdx = nearestIndex(COVER_LIMIT_OPTIONS, value.coverLimit);
  const excessIdx = nearestIndex(EXCESS_OPTIONS, value.excess);
  const delta = preview.premium - originalResult.premium;
  const pct = originalResult.premium ? Math.round((delta / originalResult.premium) * 100) : 0;

  const fixes: string[] = [];
  if (!original.mfa && value.mfa) fixes.push("turns on MFA for admin accounts");
  if (!original.backupsTested && value.backupsTested) fixes.push("tests a backup restore");
  if (!original.certified && value.certified) fixes.push("gets Cyber Essentials Plus or ISO 27001");

  return (
    <div className="space-y-4">
      <SliderRow
        label="Cover limit"
        valueLabel={formatGbpShort(value.coverLimit)}
        changed={value.coverLimit !== original.coverLimit}
        min={0}
        max={COVER_LIMIT_OPTIONS.length - 1}
        index={coverIdx}
        ticks={COVER_LIMIT_OPTIONS.map(formatGbpShort)}
        onIndex={(i) => set("coverLimit", COVER_LIMIT_OPTIONS[i])}
      />
      <SliderRow
        label="Excess"
        valueLabel={formatGbpShort(value.excess)}
        changed={value.excess !== original.excess}
        min={0}
        max={EXCESS_OPTIONS.length - 1}
        index={excessIdx}
        ticks={EXCESS_OPTIONS.map(formatGbpShort)}
        onIndex={(i) => set("excess", EXCESS_OPTIONS[i])}
      />

      <div className="space-y-1.5">
        <Toggle label="MFA on admin accounts" points={SCORING.noMfa} pointsWhen="off" checked={value.mfa} changed={value.mfa !== original.mfa} onChange={(v) => set("mfa", v)} />
        <Toggle label="Backups tested (6 months)" points={SCORING.backupsNotTested} pointsWhen="off" checked={value.backupsTested} changed={value.backupsTested !== original.backupsTested} onChange={(v) => set("backupsTested", v)} />
        <Toggle label="Security certification" points={SCORING.certified} pointsWhen="on" checked={value.certified} changed={value.certified !== original.certified} onChange={(v) => set("certified", v)} />
      </div>

      <div className="rounded-md bg-canvas p-3" aria-live="polite">
        <div className="flex items-center gap-3">
          <div>
            <div className="text-[11px] text-ink-3">Score</div>
            <div className="text-lg font-semibold">
              <AnimatedNumber value={preview.score} />
              {preview.score !== originalResult.score && (
                <span className="ml-1 text-[12px] font-normal text-ink-3">was {originalResult.score}</span>
              )}
            </div>
          </div>
          <BandBadge band={preview.band} />
          <div className="ml-auto text-right">
            <div className="text-[11px] text-ink-3">Premium</div>
            <div className="text-lg font-semibold">
              <AnimatedNumber value={preview.premium} format={(n) => formatGbp(Math.round(n))} />
            </div>
          </div>
        </div>
        {delta !== 0 && (
          <p className="mt-2 border-t border-line pt-2 text-[12px] text-ink-2">
            <span className={clsx("font-semibold", delta < 0 ? "text-low" : "text-ink")}>
              {delta < 0 ? "−" : "+"}
              {formatGbp(Math.abs(delta))} ({pct > 0 ? "+" : ""}
              {pct}%)
            </span>{" "}
            against the suggested price
            {fixes.length > 0 && <> if the customer {fixes.join(" and ")}</>}.
          </p>
        )}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  valueLabel,
  changed,
  min,
  max,
  index,
  ticks,
  onIndex,
}: {
  label: string;
  valueLabel: string;
  changed: boolean;
  min: number;
  max: number;
  index: number;
  ticks: string[];
  onIndex: (i: number) => void;
}) {
  const id = `slider-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <div>
      <div className="mb-1 flex items-baseline">
        <label htmlFor={id} className="text-ink-2">
          {label}
        </label>
        <span className={clsx("ml-auto font-semibold tabular-nums", changed && "underline decoration-dotted underline-offset-4")}>
          {valueLabel}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={index}
        aria-valuetext={valueLabel}
        onChange={(e) => onIndex(Number(e.target.value))}
        className="w-full"
      />
      <div className="flex justify-between text-[10px] text-ink-3" aria-hidden>
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

function Toggle({
  label,
  points,
  pointsWhen,
  checked,
  changed,
  onChange,
}: {
  label: string;
  points: number;
  pointsWhen: "on" | "off";
  checked: boolean;
  changed: boolean;
  onChange: (v: boolean) => void;
}) {
  const active = pointsWhen === "on" ? checked : !checked;
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-1 hover:bg-canvas">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-ink" : "bg-line-strong")}
      >
        <span className={clsx("absolute top-0.5 left-0 size-4 rounded-full bg-white shadow transition-transform", checked ? "translate-x-4" : "translate-x-0.5")} />
      </button>
      <span className="flex-1">
        {label}
        {changed && <span className="ml-1.5 text-[11px] text-ink-3">(what-if)</span>}
      </span>
      <span className={clsx("text-[12px] tabular-nums", active ? "font-semibold text-ink" : "text-ink-3")}>
        {active ? (points > 0 ? `+${points}` : `−${Math.abs(points)}`) : "0"} pts
      </span>
    </label>
  );
}
