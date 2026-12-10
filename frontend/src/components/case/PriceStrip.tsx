import type { ComparablesResponse } from "@uwq/shared";
import { formatDate, formatGbp, formatGbpShort, formatInt, formatPercent } from "@/lib/format";

const W = 900;
const H = 92;
const PAD_X = 16;
const AXIS_Y = 62;

/**
 * Strip chart: each dot is a comparable past premium (filled if it claimed),
 * a dashed median line, and this case marked below the axis.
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
  const { policies, medianPremium, claimRate, averageClaimGbp } = comparables;
  if (policies.length === 0) {
    return <p className="text-ink-2">No comparable past policies in this sector band yet.</p>;
  }

  const values = [...policies.map((p) => p.premiumGbp), suggested, ...(whatIf ? [whatIf] : [])];
  const { lo, hi, ticks } = niceScale(Math.min(...values), Math.max(...values));
  const x = (v: number) => PAD_X + ((v - lo) / (hi - lo || 1)) * (W - PAD_X * 2);

  // Stack dots that would overlap into rows above the axis.
  const rowsLastX: number[] = [];
  const dots = policies.map((p) => {
    const cx = x(p.premiumGbp);
    let row = rowsLastX.findIndex((last) => cx - last >= 9);
    if (row === -1) row = rowsLastX.length;
    rowsLastX[row] = cx;
    return { p, cx, cy: AXIS_Y - 10 - Math.min(row, 4) * 9 };
  });

  const vsMedian = medianPremium ? Math.round(((suggested - medianPremium) / medianPremium) * 100) : 0;
  const claimed = policies.filter((p) => p.claims > 0).length;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Comparable premiums from ${formatGbp(Math.min(...policies.map((p) => p.premiumGbp)))} to ${formatGbp(Math.max(...policies.map((p) => p.premiumGbp)))}, median ${formatGbp(medianPremium)}; this case ${formatGbp(suggested)}.`}>
        <line x1={PAD_X} x2={W - PAD_X} y1={AXIS_Y} y2={AXIS_Y} stroke="var(--color-line-strong)" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={AXIS_Y} y2={AXIS_Y + 3} stroke="var(--color-line-strong)" />
            <text x={x(t)} y={H - 2} textAnchor="middle" className="fill-ink-3" style={{ fontSize: 10 }}>
              {formatTick(t)}
            </text>
          </g>
        ))}

        {/* Median */}
        <line x1={x(medianPremium)} x2={x(medianPremium)} y1={8} y2={AXIS_Y} stroke="var(--color-ink-3)" strokeDasharray="3 3" />
        <text x={x(medianPremium) + 4} y={14} className="fill-ink-3" style={{ fontSize: 10 }}>
          median {formatGbp(medianPremium)}
        </text>

        {dots.map(({ p, cx, cy }) => (
          <circle key={p.id} cx={cx} cy={cy} r={3.6} fill={p.claims > 0 ? "var(--color-ink)" : "var(--color-surface)"} stroke={p.claims > 0 ? "var(--color-ink)" : "var(--color-ink-3)"} strokeWidth={1.2}>
            <title>{`${p.sector}, ${p.headcount} staff, score ${p.score}: ${formatGbp(p.premiumGbp)}${p.claims ? `, claimed ${formatGbp(p.claimedGbp)}` : ", no claims"}`}</title>
          </circle>
        ))}

        {/* This case */}
        <Marker x={x(suggested)} label={`This case ${formatGbp(suggested)}`} filled />
        {whatIf !== null && whatIf !== suggested && <Marker x={x(whatIf)} label={`What-if ${formatGbp(whatIf)}`} filled={false} below />}
      </svg>

      <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-ink-2">
        <span>
          <strong className="text-ink">{formatGbp(suggested)}</strong> is{" "}
          {Math.abs(vsMedian) < 3 ? "in line with" : `${Math.abs(vsMedian)}% ${vsMedian > 0 ? "above" : "below"}`} the median of {policies.length}{" "}
          comparables.
        </span>
        <span>
          <strong className="text-ink">
            {claimed} of {policies.length}
          </strong>{" "}
          claimed ({formatPercent(claimRate)})
          {averageClaimGbp !== null && (
            <>
              , average claim <strong className="text-ink">{formatGbp(averageClaimGbp)}</strong>
            </>
          )}
          .
        </span>
        <span className="ml-auto flex items-center gap-3 text-[11px] text-ink-3">
          <span className="flex items-center gap-1">
            <svg width="8" height="8" aria-hidden>
              <circle cx="4" cy="4" r="3" fill="var(--color-ink)" />
            </svg>
            claimed
          </span>
          <span className="flex items-center gap-1">
            <svg width="8" height="8" aria-hidden>
              <circle cx="4" cy="4" r="3" fill="none" stroke="var(--color-ink-3)" />
            </svg>
            no claim
          </span>
        </span>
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

/** Round axis bounds and evenly spaced ticks (£250, £500, £1k, £2.5k… steps). */
function niceScale(min: number, max: number) {
  const span = Math.max(max - min, 1);
  const steps = [100, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 25_000, 50_000];
  const step = steps.find((s) => span / s <= 5) ?? steps[steps.length - 1];
  const lo = Math.max(0, Math.floor((min - step * 0.25) / step) * step);
  const hi = Math.ceil((max + step * 0.25) / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-6; t += step) ticks.push(t);
  return { lo, hi, ticks };
}

function formatTick(v: number): string {
  if (v >= 1_000) return `£${+(v / 1_000).toFixed(v % 1_000 === 0 ? 0 : 1)}k`;
  return `£${v}`;
}

function Marker({ x, label, filled, below = false }: { x: number; label: string; filled: boolean; below?: boolean }) {
  const y = AXIS_Y + 2;
  const anchor = x > W - 90 ? "end" : x < 90 ? "start" : "middle";
  return (
    <g>
      <line x1={x} x2={x} y1={18} y2={AXIS_Y} stroke="var(--color-ink)" strokeWidth={filled ? 2 : 1.2} strokeDasharray={filled ? undefined : "2 2"} />
      <path d={`M ${x} ${y} l 5 8 l -10 0 z`} fill={filled ? "var(--color-ink)" : "var(--color-surface)"} stroke="var(--color-ink)" strokeWidth={1.2} />
      <text x={x} y={below ? 30 : 22} dx={anchor === "middle" ? 0 : anchor === "end" ? -4 : 4} textAnchor={anchor} className="fill-ink font-semibold" style={{ fontSize: 10.5 }} paintOrder="stroke" stroke="var(--color-surface)" strokeWidth={3}>
        {label}
      </text>
    </g>
  );
}
