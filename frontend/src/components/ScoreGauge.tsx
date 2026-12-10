import { bandForScore } from "@uwq/shared";
import { BAND_STYLE } from "@/lib/bands";

/**
 * Semicircle gauge, 0 to 100, in the band colour. On larger gauges, ticks mark
 * the band boundaries (30, 55, 75) so the position reads against the bands.
 */
export function ScoreGauge({
  score,
  size = 44,
  showValue = true,
  label,
}: {
  score: number;
  size?: number;
  showValue?: boolean;
  label?: string;
}) {
  const stroke = Math.max(4, Math.round(size / 9));
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = r + stroke / 2;
  const height = cy + stroke / 2 + (showValue ? size * 0.06 : 0);
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const value = Math.min(100, Math.max(0, score));
  const colour = BAND_STYLE[bandForScore(value)].stroke;

  const tick = (v: number) => {
    const angle = Math.PI * (1 - v / 100);
    const inner = r - stroke / 2 - 1;
    const outer = r + stroke / 2 + 1;
    return (
      <line
        key={v}
        x1={cx + inner * Math.cos(angle)}
        y1={cy - inner * Math.sin(angle)}
        x2={cx + outer * Math.cos(angle)}
        y2={cy - outer * Math.sin(angle)}
        stroke="var(--color-surface)"
        strokeWidth={1.5}
      />
    );
  };

  return (
    <svg
      width={size}
      height={height}
      viewBox={`0 0 ${size} ${height}`}
      role="img"
      aria-label={label ?? `Risk score ${value} out of 100`}
      className="overflow-visible"
    >
      <path d={arc} fill="none" stroke="var(--color-gauge-track)" strokeWidth={stroke} strokeLinecap="butt" />
      <path
        d={arc}
        fill="none"
        stroke={colour}
        strokeWidth={stroke}
        pathLength={100}
        strokeDasharray={`${value} 100`}
        className="transition-[stroke-dasharray,stroke] duration-500 ease-out"
      />
      {/* Band boundaries only where there is room; on small gauges they read as a dashed track. */}
      {size >= 64 && [30, 55, 75].map(tick)}
      {showValue && (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          className="fill-ink font-bold tabular-nums"
          style={{ fontSize: size * 0.3 }}
        >
          {value}
        </text>
      )}
    </svg>
  );
}
