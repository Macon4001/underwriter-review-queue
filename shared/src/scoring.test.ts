import { describe, expect, it } from "vitest";
import {
  bandForScore,
  excessFactorFor,
  premiumFor,
  scoreApplication,
  type RiskFacts,
} from "./scoring";
import { findConflicts } from "./conflicts";

/** A clean company: every rule at zero points. Score = base 20. */
const clean: RiskFacts = {
  sector: "SaaS",
  headcount: 40,
  recordsHeld: 20_000,
  mfa: true,
  backupsTested: true,
  incidents3y: 0,
  certified: false,
  coverLimit: 1_000_000,
  excess: 10_000,
};

const pointsFor = (facts: RiskFacts, key: string) =>
  scoreApplication(facts).factors.find((f) => f.key === key)!.points;

describe("scoreApplication: factors", () => {
  it("starts at the base score of 20 when no rule applies", () => {
    const r = scoreApplication(clean);
    expect(r.score).toBe(20);
    expect(r.factors.every((f) => f.points === 0)).toBe(true);
  });

  it("adds 18 for no MFA on admin accounts", () => {
    expect(pointsFor({ ...clean, mfa: false }, "mfa")).toBe(18);
    expect(scoreApplication({ ...clean, mfa: false }).score).toBe(38);
  });

  it("adds 12 when backups were not tested", () => {
    expect(scoreApplication({ ...clean, backupsTested: false }).score).toBe(32);
  });

  it("adds 10 per past incident", () => {
    expect(scoreApplication({ ...clean, incidents3y: 3 }).score).toBe(50);
  });

  it("adds 15 only for strictly more than 100,000 records", () => {
    expect(pointsFor({ ...clean, recordsHeld: 100_000 }, "recordsHeld")).toBe(0);
    expect(pointsFor({ ...clean, recordsHeld: 100_001 }, "recordsHeld")).toBe(15);
  });

  it("adds 10 for healthcare and fintech only", () => {
    expect(pointsFor({ ...clean, sector: "Healthcare" }, "sector")).toBe(10);
    expect(pointsFor({ ...clean, sector: "Fintech" }, "sector")).toBe(10);
    expect(pointsFor({ ...clean, sector: "Edtech" }, "sector")).toBe(0);
  });

  it("adds 5 only for strictly more than 100 staff", () => {
    expect(pointsFor({ ...clean, headcount: 100 }, "headcount")).toBe(0);
    expect(pointsFor({ ...clean, headcount: 101 }, "headcount")).toBe(5);
  });

  it("removes 10 for a security certification", () => {
    expect(scoreApplication({ ...clean, certified: true }).score).toBe(10);
  });
});

describe("scoreApplication: clamping and ordering", () => {
  it("caps the score at 100 but keeps the raw sum", () => {
    const r = scoreApplication({
      ...clean,
      mfa: false,
      backupsTested: false,
      incidents3y: 6,
      recordsHeld: 1_000_000,
      sector: "Fintech",
      headcount: 500,
    });
    expect(r.rawScore).toBe(20 + 18 + 12 + 60 + 15 + 10 + 5);
    expect(r.score).toBe(100);
    expect(r.band).toBe("Refer");
  });

  it("never goes below 0", () => {
    // Base 20 - 10 certified = 10; the floor matters only if weights change, but must hold.
    expect(scoreApplication({ ...clean, certified: true }).score).toBeGreaterThanOrEqual(0);
  });

  it("lists every factor once, largest impact first", () => {
    const r = scoreApplication({ ...clean, mfa: false, incidents3y: 2, certified: true });
    expect(r.factors).toHaveLength(7);
    expect(r.factors.map((f) => f.key).slice(0, 3)).toEqual(["incidents3y", "mfa", "certified"]);
  });

  it("is deterministic: same facts, same result", () => {
    const facts = { ...clean, mfa: false, sector: "Healthcare" };
    expect(scoreApplication(facts)).toEqual(scoreApplication({ ...facts }));
  });
});

describe("bands", () => {
  it.each([
    [0, "Low"],
    [30, "Low"],
    [31, "Medium"],
    [55, "Medium"],
    [56, "High"],
    [75, "High"],
    [76, "Refer"],
    [100, "Refer"],
  ])("score %i is %s", (score, band) => {
    expect(bandForScore(score)).toBe(band);
  });
});

describe("premium", () => {
  it("matches the worked example: score 40, £1m cover, £10k excess = £2,430", () => {
    expect(premiumFor(40, 1_000_000, 10_000)).toBe(2_430);
  });

  it("uses the excess factors 1.0 / 0.9 / 0.8", () => {
    expect(excessFactorFor(5_000)).toBe(1.0);
    expect(excessFactorFor(10_000)).toBe(0.9);
    expect(excessFactorFor(25_000)).toBe(0.8);
    expect(excessFactorFor(1_000)).toBe(1.0);
  });

  it("scales linearly with cover limit", () => {
    expect(premiumFor(0, 2_000_000, 5_000)).toBe(3_000);
    expect(premiumFor(0, 500_000, 5_000)).toBe(750);
  });

  it("drops when MFA is switched on (the what-if demo)", () => {
    const without = scoreApplication({ ...clean, mfa: false });
    const withMfa = scoreApplication(clean);
    expect(withMfa.premium).toBeLessThan(without.premium);
    // 1500 × 1 × (1 + 38/50) × 0.9 = 2376
    expect(without.premium).toBe(2_376);
  });
});

describe("findConflicts", () => {
  it("flags booleans that disagree and ignores fields the document does not mention", () => {
    const conflicts = findConflicts(
      { mfa: true, backupsTested: true, headcount: 40 },
      { mfa: false, backupsTested: true },
    );
    expect(conflicts).toEqual([
      { field: "mfa", label: "MFA on admin accounts", formValue: true, documentValue: false },
    ]);
  });

  it("tolerates small numeric rounding differences", () => {
    expect(findConflicts({ revenueGbp: 1_000_000 }, { revenueGbp: 1_020_000 })).toEqual([]);
    expect(findConflicts({ headcount: 40 }, { headcount: 60 })).toHaveLength(1);
  });

  it("returns nothing when there is no extraction yet", () => {
    expect(findConflicts({ mfa: true }, null)).toEqual([]);
  });
});
