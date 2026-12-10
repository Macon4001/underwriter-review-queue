import type { Band } from "@uwq/shared";

/** Band colours. Always rendered alongside the band name, never alone. */
export const BAND_STYLE: Record<Band, { text: string; bg: string; stroke: string; ring: string }> = {
  Low: { text: "text-low", bg: "bg-low-soft", stroke: "var(--color-low)", ring: "ring-low/25" },
  Medium: { text: "text-medium", bg: "bg-medium-soft", stroke: "var(--color-medium)", ring: "ring-medium/25" },
  High: { text: "text-high", bg: "bg-high-soft", stroke: "var(--color-high)", ring: "ring-high/25" },
  Refer: { text: "text-refer", bg: "bg-refer-soft", stroke: "var(--color-refer)", ring: "ring-refer/25" },
};

export const BAND_RANGE: Record<Band, string> = {
  Low: "0–30",
  Medium: "31–55",
  High: "56–75",
  Refer: "76–100, senior underwriter",
};
