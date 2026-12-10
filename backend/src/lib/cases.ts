import {
  DOCUMENT_KINDS,
  SENSITIVE_SECTORS,
  FIELD_LABELS,
  findConflicts,
  isResolved,
  scoreApplication,
  type ExtractableField,
  type ApplicationFacts,
  type CaseDetail,
  type ComparablePolicy,
  type ComparablesResponse,
  type DecisionView,
  type DocumentKind,
  type DocumentView,
  type QueueItem,
  type ResolutionView,
  type ScoreResult,
} from "@uwq/shared";
import type { ApplicationRow, ClaimRow, DecisionRow, DocumentRow, PolicyRow, ResolutionRow } from "../db/schema";

export function factsOf(app: ApplicationRow): ApplicationFacts {
  return {
    company: app.company,
    sector: app.sector,
    headcount: app.headcount,
    revenueGbp: app.revenueGbp,
    recordsHeld: app.recordsHeld,
    mfa: app.mfa,
    backupsTested: app.backupsTested,
    incidents3y: app.incidents3y,
    certified: app.certified,
    coverLimit: app.coverLimit,
    excess: app.excess,
  };
}

/** Disagreements between a document and the form that no resolution has settled yet. */
export function openConflicts(doc: DocumentRow, app: ApplicationRow, resolutions: readonly ResolutionRow[] = []) {
  const usable = doc.extractionStatus === "done" || doc.extractionStatus === "needs_review";
  if (!usable) return [];
  const settled = resolutions.map((r) => ({ ...r, field: r.field as ExtractableField }));
  return findConflicts(factsOf(app), doc.extractedJson).filter((c) => !isResolved(c, settled));
}

export function toDocumentView(doc: DocumentRow, app: ApplicationRow, resolutions: readonly ResolutionRow[] = []): DocumentView {
  const usable = doc.extractionStatus === "done" || doc.extractionStatus === "needs_review";
  return {
    id: doc.id,
    filename: doc.filename,
    kind: doc.kind,
    extractionStatus: doc.extractionStatus,
    extracted: doc.extractedJson ?? null,
    extractionError: doc.extractionError,
    conflicts: usable ? openConflicts(doc, app, resolutions) : [],
    uploadedAt: doc.uploadedAt.toISOString(),
    url: `/api/documents/${doc.id}/file`,
  };
}

export function toQueueItem(app: ApplicationRow, docs: DocumentRow[], resolutions: readonly ResolutionRow[] = []): QueueItem {
  const result = scoreApplication(factsOf(app));
  const views = docs.map((d) => toDocumentView(d, app, resolutions));
  const present = new Set(docs.map((d) => d.kind));
  const missingDocuments = DOCUMENT_KINDS.filter((k) => !present.has(k)) as DocumentKind[];
  const conflictCount = views.reduce((n, d) => n + d.conflicts.length, 0);
  return {
    id: app.id,
    ...factsOf(app),
    status: app.status,
    createdAt: app.createdAt.toISOString(),
    score: result.score,
    band: result.band,
    premium: result.premium,
    missingDocuments,
    conflictCount,
    autoApproveReady:
      app.status === "pending" &&
      result.band === "Low" &&
      missingDocuments.length === 0 &&
      conflictCount === 0,
  };
}

/**
 * Lower rank = needs attention sooner. Pending work first: referrals, high
 * risk, then anything with conflicts or missing documents, then routine.
 */
export function attentionRank(item: QueueItem): number {
  if (item.status !== "pending") return 9;
  if (item.band === "Refer") return 0;
  if (item.band === "High") return 1;
  if (item.conflictCount > 0 || item.missingDocuments.length > 0) return 2;
  if (item.band === "Medium") return 3;
  return 4;
}

export function sortByAttention(items: QueueItem[]): QueueItem[] {
  return [...items].sort(
    (a, b) => attentionRank(a) - attentionRank(b) || b.score - a.score || a.id - b.id,
  );
}

const fmtGbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

/** One-line summary from the top scoring factors (deterministic, no LLM). */
export function summarise(item: QueueItem, result: ScoreResult): string {
  const drivers = result.factors.filter((f) => f.points > 0).slice(0, 2);
  const credits = result.factors.filter((f) => f.points < 0);
  const describe = (key: string) =>
    ({
      mfa: "no MFA on admin accounts",
      backupsTested: "untested backups",
      incidents3y: `${item.incidents3y} past incident${item.incidents3y === 1 ? "" : "s"}`,
      recordsHeld: "a large personal data store",
      sector: `a sensitive sector (${item.sector})`,
      headcount: "a headcount over 100",
      certified: "a security certification",
    })[key] ?? key;

  const lead = `${item.sector} company, ${item.headcount} staff, ${fmtGbp.format(item.coverLimit)} cover.`;
  if (drivers.length === 0) {
    return `${lead} No risk loadings apply${credits.length ? "; certified" : ""}: a routine case.`;
  }
  const driverText = drivers.map((d) => describe(d.key)).join(" and ");
  const gaps: string[] = [];
  if (item.conflictCount > 0) gaps.push(`${item.conflictCount} document conflict${item.conflictCount === 1 ? "" : "s"}`);
  if (item.missingDocuments.length > 0) gaps.push(`missing ${item.missingDocuments.join(" and ")}`);
  return `${lead} Score driven by ${driverText}${gaps.length ? `; ${gaps.join(", ")}` : ""}.`;
}

export function toDecisionView(d: DecisionRow): DecisionView {
  return {
    id: d.id,
    action: d.action,
    finalPremium: d.finalPremium,
    reason: d.reason,
    decidedBy: d.decidedBy,
    decidedRole: d.decidedRole,
    decidedAt: d.decidedAt.toISOString(),
  };
}

export function toResolutionView(r: ResolutionRow, docs: readonly DocumentRow[]): ResolutionView {
  const field = r.field as ExtractableField;
  return {
    id: r.id,
    documentId: r.documentId,
    documentName: docs.find((d) => d.id === r.documentId)?.filename ?? null,
    field,
    label: FIELD_LABELS[field] ?? field,
    choice: r.choice,
    formValue: r.formValue,
    documentValue: r.documentValue,
    note: r.note,
    scoreBefore: r.scoreBefore,
    scoreAfter: r.scoreAfter,
    premiumBefore: r.premiumBefore,
    premiumAfter: r.premiumAfter,
    resolvedBy: r.resolvedBy,
    resolvedAt: r.resolvedAt.toISOString(),
  };
}

export function toCaseDetail(
  app: ApplicationRow,
  docs: DocumentRow[],
  decisionRows: DecisionRow[],
  resolutionRows: ResolutionRow[] = [],
): CaseDetail {
  const item = toQueueItem(app, docs, resolutionRows);
  const result = scoreApplication(factsOf(app));
  return {
    ...item,
    baseScore: result.baseScore,
    factors: result.factors,
    summary: summarise(item, result),
    documents: docs
      .slice()
      .sort((a, b) => a.uploadedAt.getTime() - b.uploadedAt.getTime())
      .map((d) => toDocumentView(d, app, resolutionRows)),
    decisions: decisionRows
      .slice()
      .sort((a, b) => b.decidedAt.getTime() - a.decidedAt.getTime())
      .map(toDecisionView),
    resolutions: resolutionRows
      .slice()
      .sort((a, b) => b.resolvedAt.getTime() - a.resolvedAt.getTime())
      .map((r) => toResolutionView(r, docs)),
  };
}

// ---------------------------------------------------------------------------
// Comparables

const isSensitive = (sector: string) => SENSITIVE_SECTORS.includes(sector);

/**
 * Distance in "similarity units": same sector band is required; within it,
 * headcount (log scale), score and cover limit (log scale) decide closeness.
 */
function distance(target: { headcount: number; score: number; coverLimit: number }, p: PolicyRow) {
  const hc = Math.abs(Math.log(target.headcount + 1) - Math.log(p.headcount + 1));
  const score = Math.abs(target.score - p.score) / 15;
  // Premiums scale with cover, so a different cover limit is the strongest mismatch.
  const cover = Math.abs(Math.log(target.coverLimit) - Math.log(p.coverLimit)) * 1.5;
  return hc + score + cover;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function findComparables(
  app: ApplicationRow,
  policies: PolicyRow[],
  claims: ClaimRow[],
  count = 15,
): ComparablesResponse {
  const { score } = scoreApplication(factsOf(app));
  const target = { headcount: app.headcount, score, coverLimit: app.coverLimit };
  const sameBand = policies.filter((p) => isSensitive(p.sector) === isSensitive(app.sector));
  const nearest = sameBand
    .map((p) => ({ p, d: distance(target, p) }))
    .sort((a, b) => a.d - b.d || a.p.id - b.p.id)
    .slice(0, count)
    .map(({ p }) => p);

  const claimsByPolicy = new Map<number, ClaimRow[]>();
  for (const c of claims) {
    const list = claimsByPolicy.get(c.policyId) ?? [];
    list.push(c);
    claimsByPolicy.set(c.policyId, list);
  }

  const result: ComparablePolicy[] = nearest.map((p) => {
    const own = claimsByPolicy.get(p.id) ?? [];
    return {
      id: p.id,
      sector: p.sector,
      headcount: p.headcount,
      score: p.score,
      coverLimit: p.coverLimit,
      excess: p.excess,
      premiumGbp: p.premiumGbp,
      startDate: p.startDate,
      claims: own.length,
      claimedGbp: own.reduce((s, c) => s + c.amountGbp, 0),
    };
  });

  const allClaims = result.flatMap((p) => claimsByPolicy.get(p.id) ?? []);
  return {
    policies: result.sort((a, b) => a.premiumGbp - b.premiumGbp),
    medianPremium: median(result.map((p) => p.premiumGbp)),
    claimRate: result.length ? result.filter((p) => p.claims > 0).length / result.length : 0,
    averageClaimGbp: allClaims.length
      ? Math.round(allClaims.reduce((s, c) => s + c.amountGbp, 0) / allClaims.length)
      : null,
  };
}
