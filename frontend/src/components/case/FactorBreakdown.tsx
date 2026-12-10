import clsx from "clsx";
import type { FactorContribution } from "@uwq/shared";
import { signed } from "@/lib/format";

const MAX_BAR = 30; // points that fill the bar; larger values clip

/**
 * One row per factor: what it is, this case's value, and its points. Rows
 * keep the original impact order so they do not jump while the what-if
 * sliders move; changed rows show old → new.
 */
export function FactorBreakdown({
  original,
  preview,
  baseScore,
  score,
  rawScore,
}: {
  original: FactorContribution[];
  preview: FactorContribution[];
  baseScore: number;
  score: number;
  rawScore: number;
}) {
  const byKey = new Map(preview.map((f) => [f.key, f]));
  return (
    <div>
      <ul className="divide-y divide-line">
        {original.map((orig) => {
          const now = byKey.get(orig.key) ?? orig;
          const changed = now.points !== orig.points || now.value !== orig.value;
          const applies = now.points !== 0;
          return (
            <li key={orig.key} className={clsx("grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-3 py-2", !applies && "text-ink-3")}>
              <div className="min-w-0">
                <div className={clsx("truncate", applies ? "font-medium text-ink" : "text-ink-2")}>{orig.label}</div>
                <div className="truncate text-[12px]">
                  {changed ? (
                    <>
                      <span className="text-ink-3 line-through">{orig.value}</span>
                      <span className="mx-1 text-ink-3">→</span>
                      <span className="font-medium text-ink">{now.value}</span>
                    </>
                  ) : (
                    <span className={applies ? "text-ink-2" : undefined}>{now.value}</span>
                  )}
                  <span className="ml-2 text-ink-3">· {orig.rule}</span>
                </div>
              </div>
              <PointsBar points={now.points} />
              <div className="text-right font-semibold tabular-nums">
                {changed && <span className="mr-1 text-[11px] font-normal text-ink-3 line-through">{signed(orig.points)}</span>}
                <span className={clsx(now.points > 0 && "text-ink", now.points < 0 && "text-low", now.points === 0 && "text-ink-3")}>
                  {signed(now.points)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-3 border-t border-line-strong pt-2.5">
        <div className="text-ink-2">
          Base {baseScore} {preview.filter((f) => f.points !== 0).map((f) => `${f.points > 0 ? "+" : "−"} ${Math.abs(f.points)}`).join(" ")}
          {rawScore !== score && <span className="text-ink-3"> = {rawScore}, capped</span>}
        </div>
        <div />
        <div className="text-right text-base font-semibold tabular-nums">{score}</div>
      </div>
    </div>
  );
}

function PointsBar({ points }: { points: number }) {
  const width = Math.min(1, Math.abs(points) / MAX_BAR) * 100;
  return (
    <div className="relative h-1.5 rounded-full bg-canvas" aria-hidden>
      <div
        className={clsx("absolute inset-y-0 rounded-full transition-[width] duration-500 ease-out", points >= 0 ? "left-0 bg-ink/70" : "left-0 bg-low")}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}
