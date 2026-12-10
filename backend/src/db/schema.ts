import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { ExtractedFacts } from "@uwq/shared";

export const applications = pgTable("applications", {
  id: serial("id").primaryKey(),
  company: text("company").notNull(),
  sector: text("sector").notNull(),
  headcount: integer("headcount").notNull(),
  revenueGbp: integer("revenue_gbp").notNull(),
  recordsHeld: integer("records_held").notNull(),
  mfa: boolean("mfa").notNull(),
  backupsTested: boolean("backups_tested").notNull(),
  incidents3y: integer("incidents_3y").notNull().default(0),
  certified: boolean("certified").notNull().default(false),
  coverLimit: integer("cover_limit").notNull(),
  excess: integer("excess").notNull(),
  status: text("status", { enum: ["pending", "approved", "referred", "declined"] })
    .notNull()
    .default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable(
  "documents",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    kind: text("kind", { enum: ["proposal", "questionnaire"] }).notNull(),
    /** Path relative to the storage root (local disk in dev; swap for object storage in prod). */
    storageUrl: text("storage_url").notNull(),
    extractionStatus: text("extraction_status", {
      enum: ["pending", "done", "needs_review", "failed"],
    })
      .notNull()
      .default("pending"),
    extractedJson: jsonb("extracted_json").$type<ExtractedFacts>(),
    extractionError: text("extraction_error"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("documents_application_idx").on(t.applicationId)],
);

export const decisions = pgTable(
  "decisions",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    action: text("action", { enum: ["approve", "adjust", "refer", "decline", "undo"] }).notNull(),
    finalPremium: integer("final_premium"),
    reason: text("reason"),
    decidedBy: text("decided_by").notNull(),
    decidedRole: text("decided_role", { enum: ["underwriter", "senior"] }).notNull().default("underwriter"),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("decisions_application_idx").on(t.applicationId)],
);

export const historicalPolicies = pgTable("historical_policies", {
  id: serial("id").primaryKey(),
  sector: text("sector").notNull(),
  headcount: integer("headcount").notNull(),
  recordsHeld: integer("records_held").notNull(),
  mfa: boolean("mfa").notNull(),
  backupsTested: boolean("backups_tested").notNull(),
  incidents3y: integer("incidents_3y").notNull(),
  certified: boolean("certified").notNull(),
  score: integer("score").notNull(),
  coverLimit: integer("cover_limit").notNull(),
  excess: integer("excess").notNull(),
  premiumGbp: integer("premium_gbp").notNull(),
  startDate: date("start_date").notNull(),
});

export const historicalClaims = pgTable(
  "historical_claims",
  {
    id: serial("id").primaryKey(),
    policyId: integer("policy_id")
      .notNull()
      .references(() => historicalPolicies.id, { onDelete: "cascade" }),
    claimDate: date("claim_date").notNull(),
    amountGbp: integer("amount_gbp").notNull(),
    cause: text("cause", { enum: ["phishing", "ransomware", "data leak"] }).notNull(),
  },
  (t) => [index("claims_policy_idx").on(t.policyId)],
);

/** An underwriter's call on a form/document disagreement. Taking the document's value also updates the application. */
export const conflictResolutions = pgTable(
  "conflict_resolutions",
  {
    id: serial("id").primaryKey(),
    applicationId: integer("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    documentId: integer("document_id").references(() => documents.id, { onDelete: "set null" }),
    field: text("field").notNull(),
    choice: text("choice", { enum: ["form", "document"] }).notNull(),
    formValue: jsonb("form_value").$type<string | number | boolean>().notNull(),
    documentValue: jsonb("document_value").$type<string | number | boolean>().notNull(),
    note: text("note"),
    scoreBefore: integer("score_before").notNull(),
    scoreAfter: integer("score_after").notNull(),
    premiumBefore: integer("premium_before").notNull(),
    premiumAfter: integer("premium_after").notNull(),
    resolvedBy: text("resolved_by").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("resolutions_application_idx").on(t.applicationId)],
);

export type ApplicationRow = typeof applications.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type DecisionRow = typeof decisions.$inferSelect;
export type PolicyRow = typeof historicalPolicies.$inferSelect;
export type ClaimRow = typeof historicalClaims.$inferSelect;
export type ResolutionRow = typeof conflictResolutions.$inferSelect;
