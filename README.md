# Underwriter review queue

A small web app where an underwriter reviews UK startup cyber insurance applications. Each case gets an explainable risk score and a suggested price, and the underwriter approves, adjusts, refers or declines it.

> Practice project. All data, risk factors and prices are invented and are not real insurance rates.

## How it works

- **The LLM extracts facts; a transparent model prices.** Claude reads uploaded PDFs against a fixed schema. A points model (`scoreApplication`) turns those facts into a score, a band and a premium. The same facts always give the same price, and every point can be explained.
- **One shared scoring function.** `shared/src/scoring.ts` is imported by the API (stored prices) and by the browser (what-if sliders), so the preview and the stored decision cannot drift apart.
- **Humans stay in the loop.** Every decision is logged with who, when and why. Adjusting a price or declining a case requires a reason.

## Layout

```
.
├── shared/     Scoring model, conflict check and API types (pure TypeScript, unit tested)
├── backend/    Express API, Postgres via Drizzle, seed script, PDF extraction
└── frontend/   Next.js app (queue and case view), Tailwind
```

npm workspaces tie the three folders together. The frontend proxies `/api/*` to the backend, so the browser only ever talks to one origin.

## Run it locally

Requirements: Node 20+ and Postgres 14+.

```bash
npm install

# 1. Database
createdb underwriter_queue
cp backend/.env.example backend/.env          # edit DATABASE_URL if needed
npm run db:push                               # create tables
npm run db:seed                               # 40 applications, 500 past policies, 60 claims, PDFs

# 2. Run both apps
npm run dev                                   # API on :4000, web app on :3000
```

Open http://localhost:3000.

### AI extraction (optional)

Without an API key, uploads are read by a rule-based parser tuned to the seed PDFs, so the demo works offline. To have Claude read uploads instead, add a key to `backend/.env`:

```
ANTHROPIC_API_KEY=...
```

Extraction uses `claude-opus-5-5` with structured outputs. The response is validated with zod before it is stored, and server-side refusal fallback is on. Set `EXTRACTION_PROVIDER=rules` to force the offline parser.

## Scoring model

The score starts at 20 points, adds or removes points per factor, and is capped at 0 to 100.

| Factor | Rule | Points |
| --- | --- | --- |
| MFA on admin accounts | Not in place | +18 |
| Backups tested in the last 6 months | No | +12 |
| Past incidents (3 years) | Per incident | +10 each |
| Personal data records held | Over 100,000 | +15 |
| Sector | Healthcare or fintech | +10 |
| Headcount | Over 100 | +5 |
| Cyber Essentials Plus or ISO 27001 | Yes | −10 |

Bands: 0–30 Low, 31–55 Medium, 56–75 High, over 75 Refer (to a senior underwriter).

```
premium = £1,500 × (cover limit / £1m) × (1 + score / 50) × excess factor
excess factor: £5k → 1.0, £10k → 0.9, £25k → 0.8
```

Worked example: a score of 40 on £1m cover with a £10k excess gives £1,500 × 1 × 1.8 × 0.9 = £2,430. This is a unit test.

```bash
npm test        # scoring and conflict tests
```

## API

| Method and path | Does |
| --- | --- |
| `GET /api/applications` | Queue with computed score, band, premium, missing docs and conflicts. Filters: `band`, `status`, `sector`, `q` |
| `GET /api/applications/:id` | One case with factors, summary, documents and decisions |
| `GET /api/applications/:id/comparables` | 15 nearest past policies (same sector band, by headcount, score and cover) with claim stats |
| `POST /api/applications/:id/documents` | Upload a PDF (`file`, `kind`); extraction runs in the background |
| `POST /api/applications/:id/decision` | `approve`, `adjust`, `refer` or `decline`; a reason is required for adjust and decline |
| `POST /api/applications/:id/conflicts/resolve` | Settle one form/document disagreement: keep the form value, or take the document's (updates the case and re-prices it) |
| `POST /api/demo/reset` | Wipe and reseed the demo data (the **Reset demo** button). On by default outside production; `DEMO_RESET=off` disables it, `DEMO_RESET=on` allows it in production |
| `POST /api/applications/bulk-approve` | Approve cases that are still auto-approve ready |
| `POST /api/quote/preview` | Score and price for any set of facts |
| `POST /api/documents/:id/retry` | Re-run a failed extraction |
| `GET /api/applications/:id/sample-questionnaire` | Demo helper: a questionnaire PDF that contradicts the form on MFA |

Referred cases can only be approved, adjusted or declined by a senior underwriter; the API returns 403 otherwise. There is no sign-in in this practice project, so the role comes from a demo switch in the profile menu and the API trusts what the browser sends. A real system would take it from the authenticated user.

A case whose documents disagree with the form cannot be approved (the API returns 409) until each disagreement is resolved. Resolving records who chose which value, the note, and the score and premium before and after.

The server always prices approvals with the shared function and never trusts a premium sent by the client. Approved and declined cases are final. A status guard inside the transaction stops two underwriters from deciding the same case twice.

## Demo script (about 2 minutes)

1. Open the queue. Select the auto-approve-ready cases and bulk approve them.
2. Open a High or Refer case and read **Why this score**.
3. In **What-if**, switch MFA on. The score, band and premium update, and the factor row shows the points that changed.
4. Check **Price context**: the price against comparable past policies and how often they claimed.
5. On a low-risk case, download the sample contradicting questionnaire and upload it. A conflict flag appears and the case leaves auto-approve.
6. Decline with a reason and see it in the decision log.

To run the demo again from the start, use **Reset demo** in the header (or `npm run db:seed`). Both produce exactly the same data.

Keyboard shortcuts in the queue: `j`/`k` move, `Enter` opens, `x` selects a ready case, `/` searches.

## Secrets

No keys are committed. `.env` files are git-ignored; only `.env.example` files with empty values are tracked. The frontend holds no secrets: it calls the backend, and only the backend reads `ANTHROPIC_API_KEY`.
