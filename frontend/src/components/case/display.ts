import type { ExtractableField } from "@uwq/shared";
import { formatGbp, formatInt } from "@/lib/format";

/** A form or document value as an underwriter would say it. */
export function displayValue(field: ExtractableField, v: unknown): string {
  if (typeof v === "boolean") {
    if (field === "certified") return v ? "Certified" : "Not certified";
    return v ? "Yes" : "No";
  }
  if (typeof v === "number") {
    return ["revenueGbp", "coverLimit", "excess"].includes(field) ? formatGbp(v) : formatInt(v);
  }
  return String(v);
}
