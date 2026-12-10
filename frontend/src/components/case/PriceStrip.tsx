"use client";

import { useState } from "react";
import type { ComparablePolicy, ComparablesResponse } from "@uwq/shared";
import { formatDate, formatGbp, formatGbpShort, formatInt, formatPercent } from "@/lib/format";

const W = 900;
const H = 168;
const PAD_X = 20;
const AXIS_Y = 140;
const DOT_R = 5.5;
const ROW_STEP = 13;
const PILL_ROW_1 = 4;
const PILL_ROW_2 = 30;
const PILL_H = 20;

/**
 * Price context: where this case's premium sits among the nearest past policies.
 * Each dot is one comparable (red = it claimed, blue = no claim); the shaded band is
 * the middle half of comparable premiums, the line through it the median.
 */
export function PriceStrip({
  comparables,
  suggested,
  whatIf,
}: {
  comparables: ComparablesResponse;
  suggested: number;
  whatIf: number | null;
}) {
  const [hover, setHover] = useState<{ p: ComparablePolicy; cx: number; cy: number } | null>(null);
  const { policies, medianPremium, claimRate, averageClaimGbp } = comparables;
  if (policies.length === 0) {
    return <p className="text-ink-2">No comparable past policies in this sector band yet.</p>;
  }

  const premiums = policies.map((p) => p.premiumGbp).sort((a, b) => a - b);
  const q1 = quantile(premiums, 0.25);
  const q3 = quantile(premiums, 0.75);
  const showWhatIf = whatIf !== null && whatIf !== suggested;

  const values = [...premiums, suggested, ...(showWhatIf ? [whatIf] : [])];
  const { lo, hi, ticks } = niceScale(Math.min(...values), Math.max(...values));
  const x = (v: number) => PAD_X + ((v - lo) / (hi - lo || 1)) * (W - PAD_X * 2);

  // Stack dots that would overlap into rows rising from the axis.
  const rowsLastX: number[] = [];
  const dots = [...policies]
    .sort((a, b) => a.premiumGbp - b.premiumGbp)
    .map((p) => {
      const cx = x(p.premiumGbp);
      let row = rowsLastX.findIndex((last) => cx - last >= DOT_R * 2 + 2);
      if (row === -1) row = rowsLastX.length;
      rowsLastX[row] = cx;
      return { p, cx, cy: AXIS_Y - 10 - Math.min(row, 5) * ROW_STEP };
    });

  // Put the "median" label on whichever side is clear of the case/what-if lines.
  const mx = x(medianPremium);
  const blockedRight = mx > W - 80 || [suggested, ...(showWhatIf ? [whatIf] : [])].some((v) => x(v) > mx && x(v) - mx < 60);
  const blockedLeft = mx < 80 || [suggested, ...(showWhatIf ? [whatIf] : [])].some((v) => x(v) < mx && mx - x(v) < 60);
  const medianLabelSide = blockedRight && !blockedLeft ? "left" : "right";

  const claimed = policies.filter((p) => p.claims > 0).length;
  const position = describePosition(suggested, medianPremium, q1, q3);
  const whatIfDelta = showWhatIf ? Math.round(((whatIf - suggested) / suggested) * 100) : 0;

  return (
    <div>
      {/* Headline numbers: readable without the chart */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="This case">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[22px] font-black tabular-nums text-ink">{formatGbp(suggested)}</span>
            <PositionChip position={position} />
          </div>
          <p className="mt-0.5 text-[12px] text-ink-2">
            {showWhatIf ? (
              <>
                What-if <strong className="tabular-nums text-ink">{formatGbp(whatIf)}</strong>{" "}
                <DeltaChip pct={whatIfDelta} />
              </>
            ) : (
              position.sentence
            )}
          </p>
        </Tile>
        <Tile label={`Median of ${policies.length} comparables`}>
          <span className="text-[22px] font-black tabular-nums text-ink">{formatGbp(medianPremium)}</span>
          <p className="mt-0.5 text-[12px] text-ink-2">
            Middle half <span className="tabular-nums text-ink">{formatGbp(q1)}–{formatGbp(q3)}</span>
          </p>
        </Tile>
        <Tile label="Claims on comparables">
          <div className="flex items-baseline gap-2">
            <span className="text-[22px] font-black tabular-nums text-ink">{formatPercent(claimRate)}</span>
            <span className="text-[12px] text-ink-2">
              {claimed} of {policies.length} claimed
            </span>
          </div>
          <ClaimBar claimed={claimed} total={policies.length} />
          <p className="mt-1 text-[12px] text-ink-2">
            {averageClaimGbp !== null ? (
              <>
                Average claim <span className="tabular-nums text-ink">{formatGbp(averageClaimGbp)}</span>
              </>
            ) : (
              "No claims paid"
            )}
          </p>
        </Tile>
      </div>

      {/* Strip chart */}
      <p className="mt-5 text-[12px] font-bold text-ink">Comparable premiums, £ per year</p>
      <div className="relative mt-1" onMouseLeave={() => setHover(null)}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full overflow-visible"
          role="img"
          aria-label={`${policies.length} comparable premiums from ${formatGbp(premiums[0])} to ${formatGbp(premiums[premiums.length - 1])}, median ${formatGbp(medianPremium)}, middle half ${formatGbp(q1)} to ${formatGbp(q3)}. This case ${formatGbp(suggested)}${showWhatIf ? `, what-if ${formatGbp(whatIf)}` : ""}.`}
        >
          {/* Middle half band + median */}
          <rect x={x(q1)} y={PILL_ROW_2 + PILL_H + 8} width={Math.max(x(q3) - x(q1), 2)} height={AXIS_Y - (PILL_ROW_2 + PILL_H + 8)} rx={4} fill="var(--color-chart-band)" />
          <line x1={x(medianPremium)} x2={x(medianPremium)} y1={PILL_ROW_2 + PILL_H + 8} y2={AXIS_Y} stroke="var(--color-ink-2)" strokeWidth={2} strokeDasharray="0.1 5" strokeLinecap="round" />
          <text
            x={x(medianPremium)}
            y={PILL_ROW_2 + PILL_H + 20}
            dx={medianLabelSide === "left" ? -5 : 5}
            textAnchor={medianLabelSide === "left" ? "end" : "start"}
            className="fill-ink-2 font-semibold"
            style={{ fontSize: 11 }}
          >
            median
          </text>

          {/* Axis */}
          <line x1={PAD_X} x2={W - PAD_X} y1={AXIS_Y} y2={AXIS_Y} stroke="var(--color-line-strong)" />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={AXIS_Y} y2={AXIS_Y + 4} stroke="var(--color-line-strong)" />
              <text x={x(t)} y={H - 6} textAnchor="middle" className="fill-ink-3 tabular-nums" style={{ fontSize: 11 }}>
                {formatTick(t)}
              </text>
            </g>
          ))}

          {/* Comparables */}
          {dots.map(({ p, cx, cy }) => {
            const active = hover?.p.id === p.id;
            return (
              <g key={p.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={active ? DOT_R + 1.5 : DOT_R}
                  fill={p.claims > 0 ? "var(--color-chart-claim)" : "var(--color-chart-noclaim)"}
                  stroke="var(--color-surface)"
                  strokeWidth={2}
                />
                <circle cx={cx} cy={cy} r={DOT_R + 5} fill="transparent" onMouseEnter={() => setHover({ p, cx, cy })} />
              </g>
            );
          })}

          {/* This case + what-if */}
          <CaseMarker x={x(suggested)} label={`This case ${formatGbp(suggested)}`} row={PILL_ROW_1} variant="case" />
          {showWhatIf && <CaseMarker x={x(whatIf)} label={`What-if ${formatGbp(whatIf)}`} row={PILL_ROW_2} variant="whatif" />}
        </svg>

        {hover && (
          <div
            className="pointer-events-none absolute z-10 w-max max-w-[240px] -translate-x-1/2 -translate-y-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] shadow-md"
            style={{ left: `${(hover.cx / W) * 100}%`, top: `calc(${(hover.cy / H) * 100}% - 10px)` }}
          >
            <div className="font-bold tabular-nums text-ink">{formatGbp(hover.p.premiumGbp)}</div>
            <div className="text-ink-2">
              {hover.p.sector} · {formatInt(hover.p.headcount)} staff · score {hover.p.score}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-ink">
              <Swatch claimed={hover.p.claims > 0} />
              {hover.p.claims > 0 ? `Claimed ${formatGbp(hover.p.claimedGbp)}` : "No claims"}
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5">
          <Swatch claimed />
          Claimed
        </span>
        <span className="flex items-center gap-1.5">
          <Swatch claimed={false} />
          No claim
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-sm bg-chart-band" aria-hidden />
          Middle half of comparables
        </span>
        <span className="text-ink-3">Hover a dot for the policy</span>
      </div>

      <details className="mt-3 text-[12px]">
        <summary className="cursor-pointer text-ink-2 hover:text-ink">Show the {policies.length} comparable policies</summary>
        <table className="mt-2 w-full text-left">
          <thead className="text-[11px] text-ink-3">
            <tr>
              <th className="py-1 font-medium">Sector</th>
              <th className="py-1 text-right font-medium">Staff</th>
              <th className="py-1 text-right font-medium">Score</th>
              <th className="py-1 text-right font-medium">Cover</th>
              <th className="py-1 text-right font-medium">Premium</th>
              <th className="py-1 text-right font-medium">Claims</th>
              <th className="py-1 pl-3 font-medium">Started</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {policies.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="py-1">{p.sector}</td>
                <td className="py-1 text-right">{formatInt(p.headcount)}</td>
                <td className="py-1 text-right">{p.score}</td>
                <td className="py-1 text-right">{formatGbpShort(p.coverLimit)}</td>
                <td className="py-1 text-right">{formatGbp(p.premiumGbp)}</td>
                <td className="py-1 text-right">{p.claims ? formatGbp(p.claimedGbp) : "–"}</td>
                <td className="py-1 pl-3 text-ink-3">{formatDate(p.startDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

type Position = { kind: "below" | "within" | "above"; pct: number; sentence: string };

function describePosition(value: number, median: number, q1: number, q3: number): Position {
  const pct = median ? Math.round(((value - median) / median) * 100) : 0;
  const kind = value < q1 ? "below" : value > q3 ? "above" : "within";
  const sentence =
    kind === "within"
      ? "Inside the middle half of comparables"
      : kind === "above"
        ? "Pricier than three quarters of comparables"
        : "Cheaper than three quarters of comparables";
  return { kind, pct, sentence };
}

function PositionChip({ position }: { position: Position }) {
  const { kind, pct } = position;
  const text = Math.abs(pct) < 3 ? "At median" : `${Math.abs(pct)}% ${pct > 0 ? "above" : "below"} median`;
  const arrow = Math.abs(pct) < 3 ? "=" : pct > 0 ? "▲" : "▼";
  // Colour says how far from normal the price is; arrow and words carry the same meaning.
  const tone =
    Math.abs(pct) < 3
      ? "border-success-line bg-success-soft text-success"
      : kind === "above"
        ? "border-high bg-high text-white"
        : kind === "below"
          ? "border-select bg-select text-white"
          : pct > 0
            ? "border-warning-line bg-warning-soft text-warning"
            : "border-info-line bg-info-soft text-info";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${tone}`}>
      <span aria-hidden className="text-[9px]">
        {arrow}
      </span>
      {text}
    </span>
  );
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3.5 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">{label}</div>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function ClaimBar({ claimed, total }: { claimed: number; total: number }) {
  return (
    <div className="mt-1.5 flex h-2 gap-[2px] overflow-hidden rounded-full" aria-hidden>
      {claimed > 0 && <span className="h-full rounded-l-full bg-chart-claim" style={{ width: `${(claimed / total) * 100}%` }} />}
      {claimed < total && <span className="h-full flex-1 rounded-r-full bg-chart-noclaim" />}
    </div>
  );
}

function Swatch({ claimed }: { claimed: boolean }) {
  return <span aria-hidden className={`inline-block size-2.5 rounded-full ${claimed ? "bg-chart-claim" : "bg-chart-noclaim"}`} />;
}

function CaseMarker({ x, label, row, variant }: { x: number; label: string; row: number; variant: "case" | "whatif" }) {
  const width = label.length * 6.6 + 18;
  const left = Math.min(Math.max(x - width / 2, 0), W - width);
  const isCase = variant === "case";
  return (
    <g>
      <line
        x1={x}
        x2={x}
        y1={row + PILL_H}
        y2={AXIS_Y + 4}
        stroke={isCase ? "var(--color-ink)" : "var(--color-select)"}
        strokeWidth={2}
        strokeDasharray={isCase ? undefined : "4 3"}
      />
      <path d={`M ${x} ${AXIS_Y + 1} l 6 9 l -12 0 z`} fill={isCase ? "var(--color-ink)" : "var(--color-surface)"} stroke={isCase ? "var(--color-ink)" : "var(--color-select)"} strokeWidth={1.5} />
      <rect
        x={left}
        y={row}
        width={width}
        height={PILL_H}
        rx={PILL_H / 2}
        fill={isCase ? "var(--color-ink)" : "var(--color-surface)"}
        stroke={isCase ? "none" : "var(--color-select)"}
        strokeWidth={1.5}
      />
      <text x={left + width / 2} y={row + 14} textAnchor="middle" className={`font-bold ${isCase ? "fill-surface" : "fill-select"}`} style={{ fontSize: 11.5 }}>
        {label}
      </text>
    </g>
  );
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const next = sorted[base + 1] ?? sorted[base];
  return Math.round(sorted[base] + (next - sorted[base]) * (pos - base));
}

/** Round axis bounds and evenly spaced ticks (£250, £500, £1k, £2.5k… steps). */
function niceScale(min: number, max: number) {
  const span = Math.max(max - min, 1);
  const steps = [100, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 25_000, 50_000];
  const step = steps.find((s) => span / s <= 6) ?? steps[steps.length - 1];
  const lo = Math.max(0, Math.floor((min - step * 0.25) / step) * step);
  const hi = Math.ceil((max + step * 0.25) / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-6; t += step) ticks.push(t);
  return { lo, hi, ticks };
}

function formatTick(v: number): string {
  if (v >= 1_000) return `£${+(v / 1_000).toFixed(2)}k`;
  return `£${v}`;
}

function DeltaChip({ pct }: { pct: number }) {
  const tone =
    pct === 0 ? "border-line bg-mist text-ink-2" : pct > 0 ? "border-warning-line bg-warning-soft text-warning" : "border-success-line bg-success-soft text-success";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px align-middle text-[11px] font-bold tabular-nums ${tone}`}>
      <span aria-hidden className="text-[9px]">
        {pct > 0 ? "▲" : pct < 0 ? "▼" : "="}
      </span>
      {pct > 0 ? "+" : ""}
      {pct}%
    </span>
  );
}
