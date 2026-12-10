import clsx from "clsx";
import type { Band } from "@uwq/shared";
import { BAND_RANGE, BAND_STYLE } from "@/lib/bands";

const SHAPE: Record<Band, string> = {
  Low: "●",
  Medium: "▲",
  High: "◆",
  Refer: "■",
};

/** Colour, a shape and the band name: readable without colour vision. */
export function BandBadge({ band, size = "sm" }: { band: Band; size?: "sm" | "md" }) {
  const s = BAND_STYLE[band];
  return (
    <span
      title={`${band} risk (score ${BAND_RANGE[band]})`}
      className={clsx(
        "inline-flex items-center gap-1 rounded-full font-medium ring-1 ring-inset whitespace-nowrap",
        s.text,
        s.bg,
        s.ring,
        size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
      )}
    >
      <span aria-hidden className="text-[8px] leading-none">
        {SHAPE[band]}
      </span>
      {band}
    </span>
  );
}
