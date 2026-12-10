import { Router, type Request, type Response } from "express";
import multer from "multer";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  APPLICATION_STATUSES,
  BANDS,
  DECISION_ACTIONS,
  UNDERWRITER_ROLES,
  DOCUMENT_KINDS,
  EXTRACTABLE_FIELDS,
  RESOLUTION_CHOICES,
  SECTORS,
  findConflicts,
  scoreApplication,
  type ApplicationStatus,
  type DecisionAction,
} from "@uwq/shared";
import { db } from "./db/client";
import {
  applications,
  conflictResolutions,
  decisions,
  documents,
  historicalClaims,
  historicalPolicies,
  type ApplicationRow,
} from "./db/schema";
import { factsOf, findComparables, openConflicts, sortByAttention, toCaseDetail, toQueueItem } from "./lib/cases";
import { extractFacts, extractionProvider } from "./lib/extraction";
import { renderQuestionnaire } from "./lib/forms";
import { readStoredFile, resolveStoragePath, safeFilename, saveFile } from "./lib/storage";
import { seedDemo } from "./seed/seed";

export const router = Router();

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

const idParam = z.coerce.number().int().positive();

async function loadApplication(rawId: unknown): Promise<ApplicationRow> {
  const parsed = idParam.safeParse(rawId);
  if (!parsed.success) throw new HttpError(400, "Invalid application id");
  const [app] = await db.select().from(applications).where(eq(applications.id, parsed.data));
  if (!app) throw new HttpError(404, "Application not found");
  return app;
}

// ---------------------------------------------------------------------------
// Queue

const queueQuery = z.object({
  band: z.enum(BANDS as [string, ...string[]]).optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  sector: z.string().min(1).optional(),
  q: z.string().trim().min(1).optional(),
});

router.get("/applications", async (req: Request, res: Response) => {
  const filters = queueQuery.safeParse(req.query);
  if (!filters.success) throw new HttpError(400, "Invalid filters", z.flattenError(filters.error));
  const { band, status, sector, q } = filters.data;

  const [apps, docs, resolutions] = await Promise.all([
    db.select().from(applications),
    db.select().from(documents),
    db.select().from(conflictResolutions),
  ]);
  const docsByApp = Map.groupBy(docs, (d) => d.applicationId);
  const resolutionsByApp = Map.groupBy(resolutions, (r) => r.applicationId);

  // 40 rows: score in memory with the shared function, then filter on the computed band.
  let items = apps.map((a) => toQueueItem(a, docsByApp.get(a.id) ?? [], resolutionsByApp.get(a.id) ?? []));
  if (band) items = items.filter((i) => i.band === band);
  if (status) items = items.filter((i) => i.status === status);
  if (sector) items = items.filter((i) => i.sector === sector);
  if (q) {
    const needle = q.toLowerCase();
    items = items.filter(
      (i) => i.company.toLowerCase().includes(needle) || i.sector.toLowerCase().includes(needle),
    );
  }
  res.json({ items: sortByAttention(items) });
});

// ---------------------------------------------------------------------------
// Case

router.get("/applications/:id", async (req, res) => {
  const app = await loadApplication(req.params.id);
  const [docs, decisionRows, resolutionRows] = await Promise.all([
    db.select().from(documents).where(eq(documents.applicationId, app.id)),
    db.select().from(decisions).where(eq(decisions.applicationId, app.id)),
    db.select().from(conflictResolutions).where(eq(conflictResolutions.applicationId, app.id)),
  ]);
  res.json(toCaseDetail(app, docs, decisionRows, resolutionRows));
});

router.get("/applications/:id/comparables", async (req, res) => {
  const app = await loadApplication(req.params.id);
  const [policies, claims] = await Promise.all([
    db.select().from(historicalPolicies),
    db.select().from(historicalClaims),
  ]);
  res.json(findComparables(app, policies, claims));
});

// ---------------------------------------------------------------------------
// Demo reset

/**
 * Put the demo data back. There is no auth, so this is off in production unless
 * DEMO_RESET=on, and DEMO_RESET=off turns it off anywhere.
 */
function demoResetEnabled(): boolean {
  const flag = process.env.DEMO_RESET;
  if (flag === "off") return false;
  return flag === "on" || process.env.NODE_ENV !== "production";
}

let resetting = false;

router.post("/demo/reset", async (_req, res) => {
  if (!demoResetEnabled()) throw new HttpError(403, "Demo reset is turned off on this server");
  if (resetting) throw new HttpError(409, "A reset is already running");
  resetting = true;
  try {
    const summary = await seedDemo();
    res.json(summary);
  } finally {
    resetting = false;
  }
});

// ---------------------------------------------------------------------------
// Conflict resolution

const DOC_NAME: Record<(typeof DOCUMENT_KINDS)[number], string> = {
  proposal: "proposal form",
  questionnaire: "security questionnaire",
};

/**
 * Why this case cannot be approved yet, if anything: a missing document (you cannot
 * underwrite without the proposal form and questionnaire) or an unresolved conflict.
 */
async function approvalBlocker(app: ApplicationRow): Promise<string | null> {
  const [docs, resolutions] = await Promise.all([
    db.select().from(documents).where(eq(documents.applicationId, app.id)),
    db.select().from(conflictResolutions).where(eq(conflictResolutions.applicationId, app.id)),
  ]);
  const missing = DOCUMENT_KINDS.filter((k) => !docs.some((d) => d.kind === k));
  if (missing.length > 0) return `Upload the ${missing.map((k) => DOC_NAME[k]).join(" and ")} before approving`;
  const open = docs.reduce((n, d) => n + openConflicts(d, app, resolutions).length, 0);
  if (open > 0) return `Resolve ${open} document conflict${open === 1 ? "" : "s"} before approving`;
  return null;
}

const resolveBody = z.object({
  documentId: z.number().int().positive(),
  field: z.enum(EXTRACTABLE_FIELDS),
  choice: z.enum(RESOLUTION_CHOICES),
  note: z.string().trim().max(500).optional(),
  resolvedBy: z.string().trim().min(1).max(80),
});

const BOOLEAN_FIELDS = new Set(["mfa", "backupsTested", "certified"]);
const STRING_FIELDS = new Set(["company", "sector"]);

/** The document's value, checked so it can be written to the application. */
function documentValueFor(field: string, value: unknown): string | number | boolean {
  if (BOOLEAN_FIELDS.has(field)) {
    if (typeof value === "boolean") return value;
  } else if (STRING_FIELDS.has(field)) {
    if (typeof value === "string" && value.trim()) {
      if (field === "sector" && !SECTORS.includes(value as (typeof SECTORS)[number])) {
        throw new HttpError(422, `"${value}" is not a sector we price; keep the form value or decline`);
      }
      return value.trim();
    }
  } else if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  throw new HttpError(422, "The document's value cannot be used for this field");
}

/**
 * Settle one form/document disagreement. Taking the document's value updates
 * the application, so the score and price move with it; either way the call is
 * recorded with who made it and what it did to the price.
 */
router.post("/applications/:id/conflicts/resolve", async (req, res) => {
  const body = resolveBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Invalid resolution", z.flattenError(body.error));
  const { documentId, field, choice, note, resolvedBy } = body.data;
  const { id: appId } = await loadApplication(req.params.id);

  const row = await db.transaction(async (tx) => {
    // Lock the case so two underwriters cannot settle the same conflict differently.
    const [app] = await tx.select().from(applications).where(eq(applications.id, appId)).for("update");
    if (!app) throw new HttpError(404, "Application not found");
    if (!DECIDABLE.includes(app.status)) throw new HttpError(409, `This case is already ${app.status}`);

    const [doc] = await tx
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.applicationId, app.id)));
    if (!doc) throw new HttpError(404, "Document not found on this case");
    const resolutions = await tx.select().from(conflictResolutions).where(eq(conflictResolutions.applicationId, app.id));
    const conflict = openConflicts(doc, app, resolutions).find((c) => c.field === field);
    if (!conflict) throw new HttpError(409, "This conflict is already resolved");

    const before = scoreApplication(factsOf(app));
    let after = before;
    if (choice === "document") {
      const value = documentValueFor(field, conflict.documentValue);
      const [updated] = await tx.update(applications).set({ [field]: value }).where(eq(applications.id, app.id)).returning();
      after = scoreApplication(factsOf(updated));
    }

    const [inserted] = await tx
      .insert(conflictResolutions)
      .values({
        applicationId: app.id,
        documentId: doc.id,
        field,
        choice,
        formValue: conflict.formValue,
        documentValue: conflict.documentValue,
        note: note || null,
        scoreBefore: before.score,
        scoreAfter: after.score,
        premiumBefore: before.premium,
        premiumAfter: after.premium,
        resolvedBy,
      })
      .returning();
    return inserted;
  });
  res.status(201).json(row);
});

// ---------------------------------------------------------------------------
// Decisions

const decisionBody = z
  .object({
    action: z.enum(DECISION_ACTIONS),
    reason: z.string().trim().max(2000).optional(),
    adjustedPremium: z.number().int().positive().max(10_000_000).optional(),
    decidedBy: z.string().trim().min(1).max(80),
    // No auth in this practice project: the role is what the browser claims.
    decidedRole: z.enum(UNDERWRITER_ROLES).default("underwriter"),
  })
  .superRefine((body, ctx) => {
    if ((body.action === "adjust" || body.action === "decline") && (body.reason ?? "").length < 5) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "A reason of at least 5 characters is required" });
    }
    if (body.action === "adjust" && body.adjustedPremium === undefined) {
      ctx.addIssue({ code: "custom", path: ["adjustedPremium"], message: "An adjusted premium is required" });
    }
  });

const STATUS_AFTER: Record<DecisionAction, ApplicationStatus> = {
  approve: "approved",
  adjust: "approved",
  refer: "referred",
  decline: "declined",
};

/** Approved and declined cases are final; pending and referred cases can be decided. */
const DECIDABLE: ApplicationStatus[] = ["pending", "referred"];

router.post("/applications/:id/decision", async (req, res) => {
  const body = decisionBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Invalid decision", z.flattenError(body.error));
  const app = await loadApplication(req.params.id);
  if (!DECIDABLE.includes(app.status)) {
    throw new HttpError(409, `This case is already ${app.status}`);
  }

  const { action, reason, adjustedPremium, decidedBy, decidedRole } = body.data;
  if (app.status === "referred") {
    if (decidedRole !== "senior") throw new HttpError(403, "Referred cases need a senior underwriter's decision");
    if (action === "refer") throw new HttpError(409, "This case is already referred");
  }
  if (action === "approve" || action === "adjust") {
    const blocker = await approvalBlocker(app);
    if (blocker) throw new HttpError(409, blocker);
  }
  // The stored price always comes from the shared scoring function, never from the client.
  const suggested = scoreApplication(factsOf(app)).premium;
  const finalPremium = action === "approve" ? suggested : action === "adjust" ? adjustedPremium! : null;

  const decision = await db.transaction(async (tx) => {
    const updated = await tx
      .update(applications)
      .set({ status: STATUS_AFTER[action] })
      .where(and(eq(applications.id, app.id), inArray(applications.status, DECIDABLE)))
      .returning({ id: applications.id });
    if (updated.length === 0) throw new HttpError(409, "This case was decided by someone else");
    const [row] = await tx
      .insert(decisions)
      .values({ applicationId: app.id, action, finalPremium, reason: reason || null, decidedBy, decidedRole })
      .returning();
    return row;
  });
  res.status(201).json(decision);
});

const bulkBody = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(100),
  decidedBy: z.string().trim().min(1).max(80),
});

/** Approve at the suggested price, but only cases that are still auto-approve ready. */
router.post("/applications/bulk-approve", async (req, res) => {
  const body = bulkBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Invalid request", z.flattenError(body.error));
  const { ids, decidedBy } = body.data;

  const [apps, docs, resolutions] = await Promise.all([
    db.select().from(applications).where(inArray(applications.id, ids)),
    db.select().from(documents).where(inArray(documents.applicationId, ids)),
    db.select().from(conflictResolutions).where(inArray(conflictResolutions.applicationId, ids)),
  ]);
  const docsByApp = Map.groupBy(docs, (d) => d.applicationId);
  const resolutionsByApp = Map.groupBy(resolutions, (r) => r.applicationId);
  const ready = apps
    .map((a) => toQueueItem(a, docsByApp.get(a.id) ?? [], resolutionsByApp.get(a.id) ?? []))
    .filter((i) => i.autoApproveReady);

  const approved: number[] = [];
  await db.transaction(async (tx) => {
    for (const item of ready) {
      const updated = await tx
        .update(applications)
        .set({ status: "approved" })
        .where(and(eq(applications.id, item.id), eq(applications.status, "pending")))
        .returning({ id: applications.id });
      if (updated.length === 0) continue;
      await tx.insert(decisions).values({
        applicationId: item.id,
        action: "approve",
        finalPremium: item.premium,
        reason: "Bulk approved: low risk, documents complete, no conflicts",
        decidedBy,
      });
      approved.push(item.id);
    }
  });
  res.json({ approved, skipped: ids.filter((id) => !approved.includes(id)) });
});

/** How long after a bulk approval it can still be undone. The UI offers 10 seconds; the rest is slack. */
const UNDO_WINDOW_MS = 60_000;

/**
 * Undo a bulk approval: return the cases to pending and log the undo. The
 * approval stays in the log, so the audit trail shows both. Only reverts a
 * case whose latest entry is an approval by the same person inside the window.
 */
router.post("/applications/bulk-approve/undo", async (req, res) => {
  const body = bulkBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Invalid request", z.flattenError(body.error));
  const { ids, decidedBy } = body.data;

  const reverted: number[] = [];
  await db.transaction(async (tx) => {
    for (const id of ids) {
      const [last] = await tx
        .select()
        .from(decisions)
        .where(eq(decisions.applicationId, id))
        .orderBy(desc(decisions.decidedAt), desc(decisions.id))
        .limit(1);
      const undoable =
        last &&
        last.action === "approve" &&
        last.decidedBy === decidedBy &&
        Date.now() - last.decidedAt.getTime() <= UNDO_WINDOW_MS;
      if (!undoable) continue;
      const updated = await tx
        .update(applications)
        .set({ status: "pending" })
        .where(and(eq(applications.id, id), eq(applications.status, "approved")))
        .returning({ id: applications.id });
      if (updated.length === 0) continue;
      await tx.insert(decisions).values({
        applicationId: id,
        action: "undo",
        finalPremium: null,
        reason: "Bulk approval undone; case returned to the queue",
        decidedBy,
      });
      reverted.push(id);
    }
  });
  res.json({ reverted, skipped: ids.filter((id) => !reverted.includes(id)) });
});

// ---------------------------------------------------------------------------
// Quote preview (the browser normally runs the same function locally)

const previewBody = z.object({
  sector: z.string().min(1),
  headcount: z.number().int().nonnegative(),
  recordsHeld: z.number().int().nonnegative(),
  mfa: z.boolean(),
  backupsTested: z.boolean(),
  incidents3y: z.number().int().nonnegative().max(50),
  certified: z.boolean(),
  coverLimit: z.number().int().positive(),
  excess: z.number().int().nonnegative(),
});

router.post("/quote/preview", (req, res) => {
  const body = previewBody.safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Invalid facts", z.flattenError(body.error));
  res.json(scoreApplication(body.data));
});

// ---------------------------------------------------------------------------
// Documents

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

async function runExtraction(documentId: number): Promise<void> {
  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId));
  if (!doc) return;
  try {
    const bytes = await readStoredFile(doc.storageUrl);
    const facts = await extractFacts(bytes);
    const [app] = await db.select().from(applications).where(eq(applications.id, doc.applicationId));
    const conflicts = app ? findConflicts(factsOf(app), facts) : [];
    await db
      .update(documents)
      .set({
        extractedJson: facts,
        extractionStatus: conflicts.length > 0 ? "needs_review" : "done",
        extractionError: null,
      })
      .where(eq(documents.id, documentId));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Extraction failed";
    console.error(`Extraction failed for document ${documentId}:`, err);
    await db
      .update(documents)
      .set({ extractionStatus: "failed", extractionError: message.slice(0, 500) })
      .where(eq(documents.id, documentId));
  }
}

router.post("/applications/:id/documents", upload.single("file"), async (req, res) => {
  const app = await loadApplication(req.params.id);
  const kind = z.enum(DOCUMENT_KINDS).safeParse(req.body?.kind);
  if (!kind.success) throw new HttpError(400, "kind must be proposal or questionnaire");
  const file = req.file;
  if (!file) throw new HttpError(400, "Attach a PDF in the 'file' field");
  const isPdf = file.buffer.subarray(0, 5).toString("latin1") === "%PDF-";
  if (!isPdf) throw new HttpError(415, "Only PDF files are accepted");

  const filename = safeFilename(file.originalname);
  const storageUrl = `uploads/${app.id}/${Date.now()}-${filename}`;
  await saveFile(storageUrl, file.buffer);
  const [doc] = await db
    .insert(documents)
    .values({ applicationId: app.id, filename, kind: kind.data, storageUrl, extractionStatus: "pending" })
    .returning();

  // Extraction runs after the response; the client polls the case for the status.
  void runExtraction(doc.id);
  res.status(201).json({ id: doc.id, extractionStatus: doc.extractionStatus, provider: extractionProvider() });
});

router.post("/documents/:id/retry", async (req, res) => {
  const id = idParam.parse(req.params.id);
  const [doc] = await db
    .update(documents)
    .set({ extractionStatus: "pending", extractionError: null })
    .where(eq(documents.id, id))
    .returning();
  if (!doc) throw new HttpError(404, "Document not found");
  void runExtraction(doc.id);
  res.status(202).json({ id: doc.id, extractionStatus: "pending" });
});

router.get("/documents/:id/file", async (req, res) => {
  const id = idParam.safeParse(req.params.id);
  if (!id.success) throw new HttpError(400, "Invalid document id");
  const [doc] = await db.select().from(documents).where(eq(documents.id, id.data));
  if (!doc) throw new HttpError(404, "Document not found");
  res.setHeader("Content-Disposition", `inline; filename="${doc.filename}"`);
  res.type("application/pdf").sendFile(resolveStoragePath(doc.storageUrl));
});

/**
 * Demo helper: a security questionnaire for this case that contradicts the
 * proposal form on MFA (and backups), to show the conflict flag.
 */
router.get("/applications/:id/sample-questionnaire", async (req, res) => {
  const app = await loadApplication(req.params.id);
  const pdf = await renderQuestionnaire({
    company: app.company,
    mfa: !app.mfa,
    backupsTested: req.query.backups === "flip" ? !app.backupsTested : app.backupsTested,
    incidents3y: app.incidents3y,
    certified: app.certified,
  });
  const name = `${safeFilename(app.company)}-security-questionnaire.pdf`;
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.type("application/pdf").send(pdf);
});

// ---------------------------------------------------------------------------

export function errorHandler(err: unknown, _req: Request, res: Response, _next: () => void) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  if (err instanceof multer.MulterError) {
    res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.message });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: "Invalid request", details: z.flattenError(err) });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
}
