/**
 * Document extraction: PDF -> text -> structured facts.
 *
 * The LLM only supplies facts in a fixed schema; it never sets a price.
 * Results are validated with zod before they are stored. Without an API key
 * a deterministic rule-based parser handles the seed PDFs, so the demo runs
 * offline.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";
import { SECTORS, type ExtractedFacts } from "@uwq/shared";

export const ExtractedFactsSchema = z.object({
  company: z.string().nullable(),
  sector: z.string().nullable(),
  headcount: z.number().int().nonnegative().nullable(),
  revenueGbp: z.number().int().nonnegative().nullable(),
  recordsHeld: z.number().int().nonnegative().nullable(),
  mfa: z.boolean().nullable(),
  backupsTested: z.boolean().nullable(),
  incidents3y: z.number().int().nonnegative().nullable(),
  certified: z.boolean().nullable(),
  coverLimit: z.number().int().nonnegative().nullable(),
  excess: z.number().int().nonnegative().nullable(),
});

export async function pdfToText(bytes: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

export type ExtractionProvider = "anthropic" | "rules";

export function extractionProvider(): ExtractionProvider {
  const configured = process.env.EXTRACTION_PROVIDER?.trim();
  if (configured === "anthropic" || configured === "rules") return configured;
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : "rules";
}

/** Map free-text sector names onto the known list where possible. */
function normaliseSector(sector: string | null | undefined): string | null {
  if (!sector) return null;
  const match = SECTORS.find((s) => s.toLowerCase() === sector.trim().toLowerCase());
  return match ?? sector.trim();
}

function compact(facts: z.infer<typeof ExtractedFactsSchema>): ExtractedFacts {
  const out: ExtractedFacts = {};
  for (const [key, value] of Object.entries(facts)) {
    if (value !== null && value !== undefined) out[key as keyof ExtractedFacts] = value;
  }
  if (typeof out.sector === "string") out.sector = normaliseSector(out.sector);
  return out;
}

// ---------------------------------------------------------------------------
// Claude extraction

const SYSTEM_PROMPT = `You read UK cyber insurance documents (proposal forms and security questionnaires) for an underwriter.
Extract only facts the document states. Use null for anything it does not state; never guess or infer from the company type.
Field meanings:
- headcount: number of employees.
- revenueGbp, coverLimit, excess: amounts in pounds as whole numbers.
- recordsHeld: number of personal data records held.
- mfa: true only if MFA is enforced on all admin accounts; partial roll-outs are false.
- backupsTested: true only if a restore from backup was tested in the last 6 months.
- incidents3y: number of cyber incidents in the last 3 years.
- certified: true only for a current Cyber Essentials Plus or ISO 27001 certificate; "working towards" is false.
- sector: one of ${SECTORS.join(", ")} if it fits, otherwise the document's wording.`;

let client: Anthropic | null = null;

async function extractWithClaude(text: string): Promise<ExtractedFacts> {
  client ??= new Anthropic();
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    // Server-side fallback: if a request is declined, the API retries it on another model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(ExtractedFactsSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `<document>\n${text}\n</document>\n\nExtract the facts from this document.`,
      },
    ],
  });
  if (response.stop_reason === "refusal") {
    throw new Error("The model declined to read this document.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("The extraction response was cut off.");
  }
  const parsed = ExtractedFactsSchema.safeParse(response.parsed_output);
  if (!parsed.success) throw new Error("The extraction did not match the expected fields.");
  return compact(parsed.data);
}

// ---------------------------------------------------------------------------
// Rule-based extraction (offline; tuned to the seed PDF wording)

const toInt = (answer: string): number | null => {
  const m = answer.replace(/,/g, "").match(/\d+/);
  return m ? Number(m[0]) : null;
};
const toYesNo = (answer: string): boolean | null => {
  if (/^\s*yes\b/i.test(answer)) return true;
  if (/^\s*no\b/i.test(answer)) return false;
  return null;
};
const toCertified = (answer: string): boolean | null => {
  if (/^\s*(none|no)\b/i.test(answer)) return false;
  if (/(cyber essentials plus|iso\s*27001)/i.test(answer)) return true;
  return null;
};

type Rule = [RegExp, keyof ExtractedFacts, (answer: string) => string | number | boolean | null];

const RULES: Rule[] = [
  [/^(company name|organisation)$/i, "company", (a) => a.trim()],
  [/^(sector|industry)$/i, "sector", (a) => a.trim()],
  [/(number of employees|headcount)/i, "headcount", toInt],
  [/annual revenue/i, "revenueGbp", toInt],
  [/personal data records/i, "recordsHeld", toInt],
  [/(\bmfa\b|multi-factor)/i, "mfa", toYesNo],
  [/backups?/i, "backupsTested", toYesNo],
  [/incidents/i, "incidents3y", toInt],
  [/certification/i, "certified", toCertified],
  [/cover limit/i, "coverLimit", toInt],
  [/^excess/i, "excess", toInt],
];

export function extractWithRules(text: string): ExtractedFacts {
  const facts: Record<string, unknown> = {};
  for (const rawLine of text.split(/\n+/)) {
    const idx = rawLine.indexOf(":");
    if (idx <= 0) continue;
    const label = rawLine.slice(0, idx).trim();
    const answer = rawLine.slice(idx + 1).trim();
    for (const [pattern, field, parse] of RULES) {
      if (field in facts || !pattern.test(label)) continue;
      const value = parse(answer);
      if (value !== null) facts[field] = value;
      break;
    }
  }
  return compact(ExtractedFactsSchema.partial().parse(facts) as z.infer<typeof ExtractedFactsSchema>);
}

// ---------------------------------------------------------------------------

export async function extractFacts(bytes: Buffer): Promise<ExtractedFacts> {
  const text = (await pdfToText(bytes)).trim();
  if (!text) throw new Error("No text found in the PDF (it may be a scan).");
  const facts =
    extractionProvider() === "anthropic" ? await extractWithClaude(text) : extractWithRules(text);
  if (Object.keys(facts).length === 0) throw new Error("No recognisable fields in this document.");
  return facts;
}
