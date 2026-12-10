/**
 * Compare facts extracted from a document with the values on the proposal
 * form, and flag every field that disagrees. The LLM supplies facts only;
 * this comparison is deterministic.
 */

export const EXTRACTABLE_FIELDS = [
  "company",
  "sector",
  "headcount",
  "revenueGbp",
  "recordsHeld",
  "mfa",
  "backupsTested",
  "incidents3y",
  "certified",
  "coverLimit",
  "excess",
] as const;
export type ExtractableField = (typeof EXTRACTABLE_FIELDS)[number];

export type ExtractedFacts = Partial<Record<ExtractableField, string | number | boolean | null>>;

export const FIELD_LABELS: Record<ExtractableField, string> = {
  company: "Company",
  sector: "Sector",
  headcount: "Headcount",
  revenueGbp: "Annual revenue",
  recordsHeld: "Personal data records",
  mfa: "MFA on admin accounts",
  backupsTested: "Backups tested (6 months)",
  incidents3y: "Incidents (3 years)",
  certified: "Security certification",
  coverLimit: "Cover limit",
  excess: "Excess",
};

export interface FactConflict {
  field: ExtractableField;
  label: string;
  formValue: string | number | boolean;
  documentValue: string | number | boolean;
}

/** Numbers within this relative tolerance count as the same (rounding on forms). */
const NUMERIC_TOLERANCE = 0.05;

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") {
    if (a === b) return true;
    const scale = Math.max(Math.abs(a), Math.abs(b), 1);
    return Math.abs(a - b) / scale <= NUMERIC_TOLERANCE;
  }
  if (typeof a === "string" && typeof b === "string") {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  return a === b;
}

export function findConflicts(
  form: Partial<Record<ExtractableField, string | number | boolean>>,
  extracted: ExtractedFacts | null | undefined,
): FactConflict[] {
  if (!extracted) return [];
  const conflicts: FactConflict[] = [];
  for (const field of EXTRACTABLE_FIELDS) {
    const docValue = extracted[field];
    const formValue = form[field];
    if (docValue === null || docValue === undefined || formValue === undefined) continue;
    if (!sameValue(formValue, docValue)) {
      conflicts.push({ field, label: FIELD_LABELS[field], formValue, documentValue: docValue });
    }
  }
  return conflicts;
}
