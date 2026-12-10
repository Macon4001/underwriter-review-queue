import type { ApplicationFacts } from "@uwq/shared";
import { renderFormPdf, type FormLine } from "./pdf";

const gbp = new Intl.NumberFormat("en-GB");
const yesNo = (v: boolean) => (v ? "Yes" : "No");

/** Proposal form: every field the applications table holds. */
export function proposalLines(f: ApplicationFacts): FormLine[] {
  return [
    { label: "Company name", answer: f.company },
    { label: "Sector", answer: f.sector },
    { label: "Number of employees", answer: String(f.headcount) },
    { label: "Annual revenue (GBP)", answer: gbp.format(f.revenueGbp) },
    { label: "Personal data records held", answer: gbp.format(f.recordsHeld) },
    { label: "MFA enforced on all admin accounts", answer: yesNo(f.mfa) },
    { label: "Backups tested in the last 6 months", answer: yesNo(f.backupsTested) },
    { label: "Cyber incidents in the last 3 years", answer: String(f.incidents3y) },
    {
      label: "Security certification (Cyber Essentials Plus or ISO 27001)",
      answer: f.certified ? "Cyber Essentials Plus" : "None",
    },
    { label: "Cover limit requested (GBP)", answer: gbp.format(f.coverLimit) },
    { label: "Excess requested (GBP)", answer: gbp.format(f.excess) },
  ];
}

/** Security questionnaire: only the security facts, in different words. */
export function questionnaireLines(
  f: Pick<ApplicationFacts, "company" | "mfa" | "backupsTested" | "incidents3y" | "certified">,
): FormLine[] {
  return [
    { label: "Organisation", answer: f.company },
    {
      label: "Is multi-factor authentication (MFA) enforced for every administrator account",
      answer: f.mfa ? "Yes - enforced via SSO for all admin consoles" : "No - enabled for email only, admin consoles pending",
    },
    {
      label: "Have backups been restored in a test in the last 6 months",
      answer: f.backupsTested ? "Yes - quarterly restore test" : "No - backups run nightly but restores are not tested",
    },
    { label: "Number of security incidents in the last 3 years", answer: String(f.incidents3y) },
    {
      label: "Current security certification",
      answer: f.certified ? "ISO 27001 (certificate attached)" : "None - working towards Cyber Essentials",
    },
  ];
}

export function renderProposal(f: ApplicationFacts) {
  return renderFormPdf(
    "Cyber Insurance Proposal Form",
    `${f.company} · UK startup cyber cover`,
    proposalLines(f),
  );
}

export function renderQuestionnaire(f: Parameters<typeof questionnaireLines>[0]) {
  return renderFormPdf(
    "Information Security Questionnaire",
    `${f.company} · completed by the applicant's IT lead`,
    questionnaireLines(f),
  );
}
