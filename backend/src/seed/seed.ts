/**
 * Seed script: 40 applications, 500 historical policies, 60 historical claims
 * and proposal / questionnaire PDFs. Deterministic: the same seed always
 * produces the same data.
 *
 * The history tells a story the scoring can use: policies without MFA claim
 * more often, healthcare and fintech hold more sensitive data, and bigger
 * record counts mean bigger claims.
 *
 * Run: npm run db:seed, or the "Reset demo" button (POST /api/demo/reset).
 * Either way it wipes and recreates all rows and seed documents.
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { sql as dsql } from "drizzle-orm";
import {
  SENSITIVE_SECTORS,
  scoreApplication,
  type ApplicationFacts,
} from "@uwq/shared";
import { db } from "../db/client";
import {
  applications,
  decisions,
  documents,
  historicalClaims,
  historicalPolicies,
} from "../db/schema";
import { extractWithRules, pdfToText } from "../lib/extraction";
import { renderProposal, renderQuestionnaire } from "../lib/forms";
import { STORAGE_ROOT, saveFile } from "../lib/storage";
import { createRandom, type Random } from "./random";

const SEED = 20261210;
// Recreated at the start of every run, so a reset in a long-running API process
// produces exactly the same data as `npm run db:seed`.
let rand = createRandom(SEED);
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-10T09:00:00Z").getTime();

// ---------------------------------------------------------------------------
// Fact generation

const SECTOR_SUFFIX: Record<string, string[]> = {
  SaaS: ["Cloud", "Labs", "Software", "Stack"],
  Fintech: ["Pay", "Capital", "Ledger", "Money"],
  Healthcare: ["Health", "Care", "Clinic", "Medical"],
  "E-commerce": ["Store", "Goods", "Shop", "Retail"],
  Edtech: ["Learn", "Academy", "Tutor", "Classroom"],
  Marketplace: ["Market", "Exchange", "Hub", "Direct"],
  Media: ["Studio", "Media", "Audio", "Press"],
  Logistics: ["Freight", "Fleet", "Routes", "Couriers"],
};

const STEMS = [
  "Kestrel", "Copperleaf", "Northbank", "Tidewell", "Harbourlight", "Fernwork", "Quayside", "Mosaic",
  "Larkspur", "Brightmoor", "Ashgrove", "Halcyon", "Wrenfield", "Saltmarsh", "Oakhurst", "Pennine",
  "Riverstone", "Thistle", "Bramble", "Cobalt", "Driftwood", "Elmstead", "Foxglove", "Granite",
  "Hollybank", "Ironbridge", "Juniper", "Kingsway", "Lantern", "Meridian", "Nettle", "Orchard",
  "Pebblebrook", "Quill", "Rowan", "Sable", "Tamar", "Umber", "Vale", "Willow",
];

function sectorWeighted(r: Random): string {
  return r.weighted([
    ["SaaS", 5],
    ["Fintech", 3],
    ["Healthcare", 3],
    ["E-commerce", 3],
    ["Edtech", 2],
    ["Marketplace", 2],
    ["Media", 1],
    ["Logistics", 1],
  ] as const);
}

type Ranges = { headcount?: [number, number]; records?: [number, number] };

/**
 * Random company facts. Archetypes pass ranges to draw *within*, rather than
 * clamping afterwards, so profiles stay varied (clamping piled most clean cases
 * onto exactly 90 staff and £6m revenue).
 */
function randomFacts(r: Random, sector = sectorWeighted(r), ranges: Ranges = {}): Omit<ApplicationFacts, "company"> {
  const sensitive = SENSITIVE_SECTORS.includes(sector);
  const headcount = r.logUniform(...(ranges.headcount ?? [6, 420]));
  // Sensitive sectors hold more records per employee.
  const recordsPerHead = sensitive ? r.logUniform(400, 6000) : r.logUniform(40, 1500);
  const rawRecords = ranges.records ? r.logUniform(...ranges.records) : headcount * recordsPerHead;
  const recordsHeld = Math.max(100, Math.round(rawRecords / 100) * 100);
  const revenueGbp = Math.round((headcount * r.int(45, 140) * 1000) / 10_000) * 10_000;
  const coverLimit =
    revenueGbp > 15_000_000
      ? r.pick([2_000_000, 5_000_000])
      : revenueGbp > 3_000_000
        ? r.pick([1_000_000, 2_000_000])
        : r.pick([250_000, 500_000, 1_000_000]);
  return {
    sector,
    headcount,
    revenueGbp,
    recordsHeld,
    mfa: r.chance(sensitive ? 0.75 : 0.65),
    backupsTested: r.chance(0.65),
    incidents3y: r.weighted([[0, 60], [1, 25], [2, 10], [3, 5]] as const),
    certified: r.chance(headcount > 60 ? 0.35 : 0.15),
    coverLimit,
    excess: r.weighted([[5_000, 3], [10_000, 4], [25_000, 2]] as const),
  };
}

/** Routine, low-risk profile so the queue always has auto-approve-ready cases. */
function cleanFacts(r: Random): Omit<ApplicationFacts, "company"> {
  const sector = r.pick(["SaaS", "E-commerce", "Edtech", "Media", "Logistics", "Marketplace"]);
  const f = randomFacts(r, sector, { headcount: [8, 90], records: [1_500, 80_000] });
  return {
    ...f,
    mfa: true,
    backupsTested: true,
    incidents3y: 0,
  };
}

/** High-loss profile that lands in Refer. */
function riskyFacts(r: Random): Omit<ApplicationFacts, "company"> {
  const f = randomFacts(r, r.pick(["Fintech", "Healthcare"]), { headcount: [120, 420], records: [350_000, 2_500_000] });
  return {
    ...f,
    mfa: false,
    backupsTested: false,
    incidents3y: r.int(1, 3),
    certified: false,
  };
}

// ---------------------------------------------------------------------------
// Applications plan

interface AppPlan {
  facts: ApplicationFacts;
  hasProposal: boolean;
  hasQuestionnaire: boolean;
  /** Questionnaire contradicts the form on MFA (and sometimes backups). */
  contradicts: false | "mfa" | "mfa+backups";
  questionnaireFails: boolean;
  outcome?: { action: "approve" | "adjust" | "refer" | "decline"; reason?: string; adjustBy?: number };
}

function planApplications(): AppPlan[] {
  const stems = rand.shuffle(STEMS);
  const profiles: Array<"clean" | "risky" | "random"> = [
    ...Array(12).fill("clean"),
    ...Array(4).fill("risky"),
    ...Array(24).fill("random"),
  ];
  const plans: AppPlan[] = profiles.map((profile, i) => {
    const base =
      profile === "clean" ? cleanFacts(rand) : profile === "risky" ? riskyFacts(rand) : randomFacts(rand);
    const company = `${stems[i]} ${rand.pick(SECTOR_SUFFIX[base.sector])}`;
    return {
      facts: { company, ...base },
      hasProposal: true,
      hasQuestionnaire: true,
      contradicts: false,
      questionnaireFails: false,
    };
  });

  // Missing documents on a few random-profile cases.
  const randomIdx = plans.map((_, i) => i).filter((i) => profiles[i] === "random");
  const [m1, m2, m3, m4, m5, m6, ...rest] = rand.shuffle(randomIdx);
  for (const i of [m1, m2, m3, m4]) plans[i].hasQuestionnaire = false;
  plans[m5].hasProposal = false;
  plans[m6].hasProposal = false;
  plans[m6].hasQuestionnaire = false;

  // Contradictions: the form says MFA is on, the questionnaire says it is not.
  const withMfa = rest.filter((i) => plans[i].facts.mfa);
  withMfa.slice(0, 3).forEach((i) => (plans[i].contradicts = "mfa"));
  withMfa.slice(3, 5).forEach((i) => (plans[i].contradicts = "mfa+backups"));
  // One clean-looking case whose questionnaire contradicts the form: not auto-approvable.
  plans[1].contradicts = "mfa";

  // One questionnaire that fails extraction (shows the error state).
  const failIdx = rest.find((i) => !plans[i].contradicts && plans[i].hasQuestionnaire)!;
  plans[failIdx].questionnaireFails = true;

  // A few cases already decided, so the log and statuses are not empty.
  plans[10].outcome = { action: "approve" };
  plans[11].outcome = { action: "approve" };
  const decidedRandom = rest.filter((i) => !plans[i].contradicts && i !== failIdx).slice(0, 3);
  plans[decidedRandom[0]].outcome = {
    action: "adjust",
    reason: "Long claims-free history with previous insurer; matched comparable median.",
    adjustBy: -0.08,
  };
  plans[decidedRandom[1]].outcome = {
    action: "refer",
    reason: "Revenue jumped 3x this year; want a senior view on the cover limit.",
  };
  plans[decidedRandom[2]].outcome = {
    action: "decline",
    reason: "Unpatched VPN appliance disclosed in questionnaire notes; outside appetite.",
  };
  return plans;
}

// ---------------------------------------------------------------------------
// History

function historicalPolicyRows() {
  const rows = [];
  for (let i = 0; i < 500; i++) {
    const f = randomFacts(rand);
    const { score, premium } = scoreApplication(f);
    // Past prices drift ±12% around today's formula (different underwriters, market cycle).
    const premiumGbp = Math.round((premium * (0.88 + rand.next() * 0.24)) / 10) * 10;
    const start = new Date(Date.UTC(2023, 0, 1) + rand.int(0, 3 * 365) * DAY);
    rows.push({
      sector: f.sector,
      headcount: f.headcount,
      recordsHeld: f.recordsHeld,
      mfa: f.mfa,
      backupsTested: f.backupsTested,
      incidents3y: f.incidents3y,
      certified: f.certified,
      score,
      coverLimit: f.coverLimit,
      excess: f.excess,
      premiumGbp,
      startDate: start.toISOString().slice(0, 10),
    });
  }
  return rows;
}

type PolicyForClaims = { id: number } & ReturnType<typeof historicalPolicyRows>[number];

function claimRows(policies: PolicyForClaims[], count = 60) {
  // Weight each policy's chance of a claim by the same risk story the score tells.
  const weightOf = (p: PolicyForClaims) =>
    (p.mfa ? 1 : 3.2) *
    (p.backupsTested ? 1 : 1.6) *
    (1 + 0.5 * p.incidents3y) *
    (SENSITIVE_SECTORS.includes(p.sector) ? 1.5 : 1) *
    (p.certified ? 0.6 : 1);

  const pool = policies.map((p) => ({ p, w: weightOf(p) }));
  const chosen: PolicyForClaims[] = [];
  while (chosen.length < count && pool.length) {
    const total = pool.reduce((s, x) => s + x.w, 0);
    let r = rand.next() * total;
    const idx = pool.findIndex((x) => (r -= x.w) <= 0);
    chosen.push(pool.splice(idx === -1 ? pool.length - 1 : idx, 1)[0].p);
  }

  return chosen.map((p) => {
    const sensitive = SENSITIVE_SECTORS.includes(p.sector);
    const cause = rand.weighted([
      ["phishing", 4],
      ["ransomware", p.backupsTested ? 2 : 4],
      ["data leak", sensitive || p.recordsHeld > 100_000 ? 4 : 1.5],
    ] as const);
    // Bigger record counts mean bigger claims; ransomware is costly regardless.
    const recordsCost = p.recordsHeld * (0.15 + rand.next() * 0.35);
    const base =
      cause === "phishing"
        ? rand.int(6_000, 35_000)
        : cause === "ransomware"
          ? rand.int(40_000, 180_000)
          : rand.int(10_000, 30_000);
    const amountGbp = Math.min(p.coverLimit, Math.round((base + recordsCost) / 100) * 100);
    const claimDate = new Date(Date.parse(p.startDate) + rand.int(20, 340) * DAY)
      .toISOString()
      .slice(0, 10);
    return { policyId: p.id, claimDate, amountGbp, cause };
  });
}

// ---------------------------------------------------------------------------

const UNDERWRITERS = ["Priya Shah", "Tom Okafor", "Elena Rossi"];

export interface SeedSummary {
  applications: number;
  bands: Record<string, number>;
  documents: number;
  policies: number;
  claims: number;
  noMfaShareOfPolicies: number;
  noMfaShareOfClaims: number;
}

/** Wipe every table and stored upload, then recreate the deterministic demo data. */
export async function seedDemo(): Promise<SeedSummary> {
  rand = createRandom(SEED);
  await db.execute(
    dsql`truncate table conflict_resolutions, decisions, documents, applications, historical_claims, historical_policies restart identity cascade`,
  );
  await rm(path.join(STORAGE_ROOT, "seed"), { recursive: true, force: true });
  await rm(path.join(STORAGE_ROOT, "uploads"), { recursive: true, force: true });

  // History first.
  const policyRows = historicalPolicyRows();
  const insertedPolicies = await db.insert(historicalPolicies).values(policyRows).returning();
  const claims = claimRows(insertedPolicies as PolicyForClaims[]);
  await db.insert(historicalClaims).values(claims);

  // Applications, documents and decisions.
  const plans = planApplications();
  let docCount = 0;
  for (const [i, plan] of plans.entries()) {
    const createdAt = new Date(NOW - (plans.length - i) * 2.7 * 60 * 60 * 1000);
    const [app] = await db
      .insert(applications)
      .values({ ...plan.facts, status: "pending", createdAt })
      .returning();

    if (plan.hasProposal) {
      const pdf = await renderProposal(plan.facts);
      const storageUrl = `seed/${app.id}/proposal-form.pdf`;
      await saveFile(storageUrl, pdf);
      const extracted = extractWithRules(await pdfToText(pdf));
      await db.insert(documents).values({
        applicationId: app.id,
        filename: "proposal-form.pdf",
        kind: "proposal",
        storageUrl,
        extractionStatus: "done",
        extractedJson: extracted,
        uploadedAt: new Date(createdAt.getTime() + 60_000),
      });
      docCount++;
    }

    if (plan.hasQuestionnaire) {
      const stated = {
        ...plan.facts,
        mfa: plan.contradicts ? !plan.facts.mfa : plan.facts.mfa,
        backupsTested:
          plan.contradicts === "mfa+backups" ? !plan.facts.backupsTested : plan.facts.backupsTested,
      };
      const pdf = await renderQuestionnaire(stated);
      const storageUrl = `seed/${app.id}/security-questionnaire.pdf`;
      await saveFile(storageUrl, pdf);
      const extracted = plan.questionnaireFails ? null : extractWithRules(await pdfToText(pdf));
      await db.insert(documents).values({
        applicationId: app.id,
        filename: "security-questionnaire.pdf",
        kind: "questionnaire",
        storageUrl,
        extractionStatus: plan.questionnaireFails ? "failed" : plan.contradicts ? "needs_review" : "done",
        extractedJson: extracted,
        extractionError: plan.questionnaireFails
          ? "No text found in the PDF (it may be a scan)."
          : null,
        uploadedAt: new Date(createdAt.getTime() + 120_000),
      });
      docCount++;
    }

    if (plan.outcome) {
      const { premium } = scoreApplication(plan.facts);
      const { action, reason, adjustBy } = plan.outcome;
      const finalPremium =
        action === "approve"
          ? premium
          : action === "adjust"
            ? Math.round((premium * (1 + (adjustBy ?? 0))) / 10) * 10
            : null;
      await db.insert(decisions).values({
        applicationId: app.id,
        action,
        finalPremium,
        reason: reason ?? null,
        decidedBy: UNDERWRITERS[i % UNDERWRITERS.length],
        decidedAt: new Date(createdAt.getTime() + 3 * 60 * 60 * 1000),
      });
      const status = action === "refer" ? "referred" : action === "decline" ? "declined" : "approved";
      await db.update(applications).set({ status }).where(dsql`${applications.id} = ${app.id}`);
    }
  }

  const bands = plans.reduce<Record<string, number>>((acc, p) => {
    const b = scoreApplication(p.facts).band;
    acc[b] = (acc[b] ?? 0) + 1;
    return acc;
  }, {});
  const noMfa = insertedPolicies.filter((p) => !p.mfa);
  const noMfaClaims = claims.filter((c) => noMfa.some((p) => p.id === c.policyId)).length;
  return {
    applications: plans.length,
    bands,
    documents: docCount,
    policies: insertedPolicies.length,
    claims: claims.length,
    noMfaShareOfPolicies: noMfa.length / insertedPolicies.length,
    noMfaShareOfClaims: noMfaClaims / claims.length,
  };
}
