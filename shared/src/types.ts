/** API contract shared by the backend responses and the frontend. */
import type { Band, FactorContribution, RiskFacts } from "./scoring";
import type { ExtractableField, ExtractedFacts, FactConflict, ResolutionChoice } from "./conflicts";

export const APPLICATION_STATUSES = ["pending", "approved", "referred", "declined"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const DECISION_ACTIONS = ["approve", "adjust", "refer", "decline"] as const;
export type DecisionAction = (typeof DECISION_ACTIONS)[number];

/** Everything that can appear in a case's decision log: decisions plus an undone bulk approval. */
export const LOG_ACTIONS = [...DECISION_ACTIONS, "undo"] as const;
export type LogAction = (typeof LOG_ACTIONS)[number];

/** Actions that cannot be recorded without a written reason. */
/** Referred cases can only be decided by a senior underwriter. */
export const UNDERWRITER_ROLES = ["underwriter", "senior"] as const;
export type UnderwriterRole = (typeof UNDERWRITER_ROLES)[number];

export const REASON_REQUIRED: readonly DecisionAction[] = ["adjust", "decline"];

export const DOCUMENT_KINDS = ["proposal", "questionnaire"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export type ExtractionStatus = "pending" | "done" | "needs_review" | "failed";

export interface ApplicationFacts extends RiskFacts {
  company: string;
  revenueGbp: number;
}

export interface QueueItem extends ApplicationFacts {
  id: number;
  status: ApplicationStatus;
  createdAt: string;
  score: number;
  band: Band;
  premium: number;
  missingDocuments: DocumentKind[];
  conflictCount: number;
  autoApproveReady: boolean;
}

export interface DocumentView {
  id: number;
  filename: string;
  kind: DocumentKind;
  extractionStatus: ExtractionStatus;
  extracted: ExtractedFacts | null;
  extractionError: string | null;
  conflicts: FactConflict[];
  uploadedAt: string;
  url: string;
}

export interface DecisionView {
  id: number;
  action: LogAction;
  finalPremium: number | null;
  reason: string | null;
  decidedBy: string;
  decidedRole: UnderwriterRole;
  decidedAt: string;
}

export interface ResolutionView {
  id: number;
  documentId: number | null;
  documentName: string | null;
  field: ExtractableField;
  label: string;
  choice: ResolutionChoice;
  formValue: string | number | boolean;
  documentValue: string | number | boolean;
  note: string | null;
  scoreBefore: number;
  scoreAfter: number;
  premiumBefore: number;
  premiumAfter: number;
  resolvedBy: string;
  resolvedAt: string;
}

export interface CaseDetail extends QueueItem {
  baseScore: number;
  factors: FactorContribution[];
  summary: string;
  documents: DocumentView[];
  decisions: DecisionView[];
  resolutions: ResolutionView[];
}

export interface ComparablePolicy {
  id: number;
  sector: string;
  headcount: number;
  score: number;
  coverLimit: number;
  excess: number;
  premiumGbp: number;
  startDate: string;
  claims: number;
  claimedGbp: number;
}

export interface ComparablesResponse {
  policies: ComparablePolicy[];
  medianPremium: number;
  claimRate: number;
  averageClaimGbp: number | null;
}
