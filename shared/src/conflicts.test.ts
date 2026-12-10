import { describe, expect, it } from "vitest";
import { findConflicts, isResolved, type FactConflict } from "./conflicts";

const mfaConflict: FactConflict = { field: "mfa", label: "MFA on admin accounts", formValue: true, documentValue: false };

describe("isResolved", () => {
  it("is open with no resolutions", () => {
    expect(isResolved(mfaConflict, [])).toBe(false);
  });

  it("is settled by a resolution on the same field and values", () => {
    expect(isResolved(mfaConflict, [{ field: "mfa", formValue: true, documentValue: false }])).toBe(true);
  });

  it("stays settled once the document's value is taken (the pair is reversed on other documents)", () => {
    // Form now says false (taken from the questionnaire); the proposal PDF still says true.
    const reversed: FactConflict = { ...mfaConflict, formValue: false, documentValue: true };
    expect(isResolved(reversed, [{ field: "mfa", formValue: true, documentValue: false }])).toBe(true);
  });

  it("reopens when a document brings a third value", () => {
    const conflict: FactConflict = { field: "headcount", label: "Headcount", formValue: 40, documentValue: 90 };
    expect(isResolved(conflict, [{ field: "headcount", formValue: 40, documentValue: 60 }])).toBe(false);
  });

  it("does not settle a different field", () => {
    expect(isResolved(mfaConflict, [{ field: "backupsTested", formValue: true, documentValue: false }])).toBe(false);
  });
});

describe("findConflicts", () => {
  it("ignores numbers within 5%", () => {
    expect(findConflicts({ headcount: 100 }, { headcount: 104 })).toEqual([]);
    expect(findConflicts({ headcount: 100 }, { headcount: 120 })).toHaveLength(1);
  });
});
