/**
 * Transparent points model for UK startup cyber insurance.
 *
 * One pure function, `scoreApplication`, turns facts into a score, a band, a
 * premium and the list of factor contributions that explain them. It is
 * imported by the backend (stored prices) and by the browser (what-if
 * sliders), so the two can never disagree.
 *
 * All weights are invented practice values, not real insurance rates.
 */

export const SECTORS = [
  "SaaS",
  "Fintech",
  "Healthcare",
  "E-commerce",
  "Edtech",
  "Marketplace",
  "Media",
  "Logistics",
] as const;
export type Sector = (typeof SECTORS)[number];

/** Sectors that hold more sensitive data and carry a loading. */
export const SENSITIVE_SECTORS: readonly string[] = ["Healthcare", "Fintech"];

export const COVER_LIMIT_OPTIONS = [250_000, 500_000, 1_000_000, 2_000_000, 5_000_000] as const;

/** Excess (deductible) in GBP mapped to its premium multiplier. */
export const EXCESS_FACTORS: ReadonlyArray<{ excess: number; factor: number }> = [
  { excess: 5_000, factor: 1.0 },
  { excess: 10_000, factor: 0.9 },
  { excess: 25_000, factor: 0.8 },
];
export const EXCESS_OPTIONS = EXCESS_FACTORS.map((e) => e.excess);

export const SCORING = {
  baseScore: 20,
  baseRateGbp: 1_500,
  noMfa: 18,
  backupsNotTested: 12,
  perIncident: 10,
  largeRecords: 15,
  largeRecordsThreshold: 100_000,
  sensitiveSector: 10,
  largeHeadcount: 5,
  largeHeadcountThreshold: 100,
  certified: -10,
} as const;

export type Band = "Low" | "Medium" | "High" | "Refer";
export const BANDS: readonly Band[] = ["Low", "Medium", "High", "Refer"];

export interface RiskFacts {
  sector: string;
  headcount: number;
  recordsHeld: number;
  mfa: boolean;
  backupsTested: boolean;
  incidents3y: number;
  certified: boolean;
  coverLimit: number;
  excess: number;
}

export type FactorKey =
  | "mfa"
  | "backupsTested"
  | "incidents3y"
  | "recordsHeld"
  | "sector"
  | "headcount"
  | "certified";

export interface FactorContribution {
  key: FactorKey;
  /** What the factor is, e.g. "MFA on admin accounts". */
  label: string;
  /** This case's value, e.g. "Not in place". */
  value: string;
  /** Points added (positive) or removed (negative). Zero when the rule does not apply. */
  points: number;
  /** The rule in words, e.g. "+18 if not in place". */
  rule: string;
}

export interface ScoreResult {
  baseScore: number;
  /** Sum before clamping to 0..100. */
  rawScore: number;
  score: number;
  band: Band;
  premium: number;
  excessFactor: number;
  /** Every factor, sorted by impact (largest absolute points first). */
  factors: FactorContribution[];
}

export function bandForScore(score: number): Band {
  if (score <= 30) return "Low";
  if (score <= 55) return "Medium";
  if (score <= 75) return "High";
  return "Refer";
}

/** Multiplier for the highest listed excess at or below the requested one. */
export function excessFactorFor(excess: number): number {
  let factor = EXCESS_FACTORS[0].factor;
  for (const option of EXCESS_FACTORS) {
    if (excess >= option.excess) factor = option.factor;
  }
  return factor;
}

export function premiumFor(score: number, coverLimit: number, excess: number): number {
  const raw =
    SCORING.baseRateGbp * (coverLimit / 1_000_000) * (1 + score / 50) * excessFactorFor(excess);
  return Math.round(raw);
}

const fmtInt = new Intl.NumberFormat("en-GB");

function factorRows(f: RiskFacts): FactorContribution[] {
  const sensitive = SENSITIVE_SECTORS.includes(f.sector);
  const incidents = Math.max(0, Math.floor(f.incidents3y));
  return [
    {
      key: "mfa",
      label: "MFA on admin accounts",
      value: f.mfa ? "In place" : "Not in place",
      points: f.mfa ? 0 : SCORING.noMfa,
      rule: `+${SCORING.noMfa} if not in place`,
    },
    {
      key: "backupsTested",
      label: "Backups tested in the last 6 months",
      value: f.backupsTested ? "Yes" : "No",
      points: f.backupsTested ? 0 : SCORING.backupsNotTested,
      rule: `+${SCORING.backupsNotTested} if not tested`,
    },
    {
      key: "incidents3y",
      label: "Past incidents (3 years)",
      value: incidents === 1 ? "1 incident" : `${incidents} incidents`,
      points: incidents * SCORING.perIncident,
      rule: `+${SCORING.perIncident} per incident`,
    },
    {
      key: "recordsHeld",
      label: "Personal data records held",
      value: fmtInt.format(f.recordsHeld),
      points: f.recordsHeld > SCORING.largeRecordsThreshold ? SCORING.largeRecords : 0,
      rule: `+${SCORING.largeRecords} if over ${fmtInt.format(SCORING.largeRecordsThreshold)}`,
    },
    {
      key: "sector",
      label: "Sector",
      value: f.sector,
      points: sensitive ? SCORING.sensitiveSector : 0,
      rule: `+${SCORING.sensitiveSector} for healthcare or fintech`,
    },
    {
      key: "headcount",
      label: "Headcount",
      value: fmtInt.format(f.headcount),
      points: f.headcount > SCORING.largeHeadcountThreshold ? SCORING.largeHeadcount : 0,
      rule: `+${SCORING.largeHeadcount} if over ${SCORING.largeHeadcountThreshold}`,
    },
    {
      key: "certified",
      label: "Cyber Essentials Plus or ISO 27001",
      value: f.certified ? "Certified" : "Not certified",
      points: f.certified ? SCORING.certified : 0,
      rule: `${SCORING.certified} if certified`,
    },
  ];
}

export function scoreApplication(facts: RiskFacts): ScoreResult {
  const factors = factorRows(facts);
  const rawScore = SCORING.baseScore + factors.reduce((sum, f) => sum + f.points, 0);
  const score = Math.min(100, Math.max(0, rawScore));
  const order = new Map(factors.map((f, i) => [f.key, i]));
  // Stable sort: by absolute impact, then by the fixed order above.
  const sorted = [...factors].sort(
    (a, b) => Math.abs(b.points) - Math.abs(a.points) || order.get(a.key)! - order.get(b.key)!,
  );
  return {
    baseScore: SCORING.baseScore,
    rawScore,
    score,
    band: bandForScore(score),
    premium: premiumFor(score, facts.coverLimit, facts.excess),
    excessFactor: excessFactorFor(facts.excess),
    factors: sorted,
  };
}
