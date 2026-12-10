# Underwriter review queue

A web app where an underwriter reviews cyber insurance applications from UK startups. Each case gets an explainable risk score and a suggested price. The underwriter checks it against the company's documents and similar past policies, then approves, adjusts, refers or declines it.

> Practice project. All data, risk factors and prices are invented and are not real insurance rates.

![The review queue: cases grouped by what needs review, with risk score, cover, premium per £1m, documents and age](docs/screenshots/queue.png)

## What it does

**Queue**
- Cases are grouped into **Needs review** (High or Refer risk, document conflicts, missing documents) and **Auto-approve ready** (Low risk, documents complete, no conflicts).
- Columns: company, sector, staff, revenue, risk score and band, cover, premium (with a per-£1m rate so prices compare across cover limits), documents and how long ago the case was received.
- Filters by band, status and sector, plus search and keyboard shortcuts.
- **Bulk approve**: select ready cases (or a whole group), review them in a confirmation dialog where you can untick any, then approve. A toast offers **Undo** for 10 seconds.

**Case view**
- **Why this score**: every factor with its points, so the score can be explained line by line.
- **What-if**: change cover, excess, MFA, backups and certification and see the score, band and premium update. It runs the same scoring function the server uses.
- **Price context**: this case's premium against the 15 nearest past policies, with the median, the middle half of prices, which of them claimed, and the claim rate.
- **Documents**: upload the proposal form and security questionnaire. Facts are extracted and compared with the form, and any disagreement is flagged.
- **Decision bar and log**: every decision and conflict resolution is logged with who, when and why.

**Rules that protect the price**
- **Missing documents block approval.** Without the proposal form and questionnaire, Approve and "Approve, adjust price" are locked.
- **Document conflicts block approval.** Each disagreement shows both values and what each would do to the band and premium. The underwriter keeps the form's value or takes the document's. Taking the document's value updates the case and re-prices it.
- **Referred cases need a senior underwriter.** An underwriter sees "Awaiting senior decision" and the referral reason; only a senior can approve, adjust or decline.
- Refer and Decline stay available while approval is blocked. The API enforces all three rules, not just the UI.

## Screenshots

**Bulk approve.** Select the ready cases, then review them before anything is approved. Untick any you are unsure about.

![Review dialog listing 13 low-risk cases with score, cover and premium, and an "Approve 13 cases" button](docs/screenshots/bulk-approve.png)

**Explain and test a price.** Every factor's points, and a what-if that re-prices in the browser. Here switching MFA on takes Willow Health from Refer at £3,360 to High at £2,928.

![Case view for Willow Health with the factor breakdown and the what-if panel showing MFA switched on](docs/screenshots/case-what-if.png)

**Price context, with a what-if.** The premium against the 15 nearest past policies: the median, the middle half, and which of them claimed. A what-if adds its own marker, so you can see where the new price would sit. Here MFA on moves Willow Health from £3,360 to £2,928, below the middle half.

![Price context for Willow Health: headline tiles with a "9% below median" badge and "What-if £2,928, −13%", and a strip of comparable premiums with "This case" and a dashed "What-if" marker](docs/screenshots/price-context-what-if.png)

**Document conflicts block approval.** Each disagreement shows what either value would do to the band and premium. Both approve buttons stay locked until it is resolved.

![Harbourlight Health: the questionnaire says no MFA, the form says yes; choosing the questionnaire shows a re-price to £7,500, and the approve buttons are locked](docs/screenshots/conflict.png)

**Referred cases wait for a senior underwriter.** The referral reason is shown and the decision buttons are hidden.

![Copperleaf Tutor marked Referred, with an "Awaiting senior decision" bar showing who referred it and why](docs/screenshots/referral.png)

## How it works

- **The LLM extracts facts; a transparent model prices.** Claude reads uploaded PDFs against a fixed schema. A points model (`scoreApplication`) turns those facts into a score, a band and a premium. The same facts always give the same price.
- **One shared scoring function.** `shared/src/scoring.ts` is used by the API (stored prices) and by the browser (what-if), so a preview and the stored decision cannot drift apart.
- **The server never trusts a price from the client.** Approvals are priced by the shared function; only an adjusted price (with a required reason) is taken from the underwriter.
- **Conflict checks are deterministic.** `findConflicts` compares extracted facts with the form (numbers within 5% count as the same). Resolutions are matched by field and the disputed pair of values, so taking the questionnaire's value does not make the proposal PDF "disagree" straight away, while a document bringing a third value reopens the question.

## Layout

```
.
├── shared/     Scoring model, conflict check and API types (pure TypeScript, unit tested)
├── backend/    Express API, Postgres via Drizzle, seed data, PDF generation and extraction
└── frontend/   Next.js app (queue and case view), Tailwind, Doberman Insurance brand
```

npm workspaces tie the three folders together. The frontend proxies `/api/*` to the backend, so the browser only talks to one origin.

Data model: `applications`, `documents`, `decisions` (with the decider's role), `conflict_resolutions` (choice, note, score and premium before and after), and the history used for price context, `historical_policies` and `historical_claims`.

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

Other commands:

```bash
npm test             # scoring and conflict tests (vitest)
npm run typecheck    # all three workspaces
```

### AI extraction (optional)

Without an API key, uploads are read by a rule-based parser tuned to the seed PDFs, so the demo works offline. To have Claude read uploads instead, add a key to `backend/.env`:

```
ANTHROPIC_API_KEY=...
```

Extraction uses `claude-opus-5-5` with structured outputs. The response is validated with zod before it is stored, and server-side refusal fallback is on. Set `EXTRACTION_PROVIDER=rules` to force the offline parser.

### Settings (`backend/.env`)

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `PORT` | API port (default 4000) |
| `CORS_ORIGINS` | Origins allowed to call the API directly |
| `EXTRACTION_PROVIDER` | `anthropic` or `rules`; defaults to `anthropic` when a key is set |
| `ANTHROPIC_API_KEY` | Only needed for Claude extraction |
| `DEMO_RESET` | The **Reset demo** button is on outside production; `off` disables it, `on` allows it in production |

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

Bands: 0–30 Low, 31–55 Medium, 56–75 High, over 75 Refer.

```
premium = £1,500 × (cover limit / £1m) × (1 + score / 50) × excess factor
excess factor: £5k → 1.0, £10k → 0.9, £25k → 0.8
```

Worked example: a score of 40 on £1m cover with a £10k excess gives £1,500 × 1 × 1.8 × 0.9 = £2,430. This is a unit test.

## API

| Method and path | Does |
| --- | --- |
| `GET /api/applications` | Queue with computed score, band, premium, missing documents and open conflicts. Filters: `band`, `status`, `sector`, `q` |
| `GET /api/applications/:id` | One case with factors, summary, documents, decisions and conflict resolutions |
| `GET /api/applications/:id/comparables` | 15 nearest past policies (same sector band, by headcount, score and cover) with claim stats |
| `POST /api/applications/:id/documents` | Upload a PDF (`file`, `kind`); extraction runs in the background |
| `POST /api/documents/:id/retry` | Re-run a failed extraction |
| `POST /api/applications/:id/conflicts/resolve` | Settle one disagreement: keep the form value, or take the document's (updates the case and re-prices it) |
| `POST /api/applications/:id/decision` | `approve`, `adjust`, `refer` or `decline` with `decidedBy` and `decidedRole`; a reason is required for adjust and decline |
| `POST /api/applications/bulk-approve` | Approve cases that are still auto-approve ready |
| `POST /api/applications/bulk-approve/undo` | Undo a bulk approval within 60 seconds, by the same underwriter |
| `POST /api/quote/preview` | Score and price for any set of facts |
| `GET /api/applications/:id/sample-questionnaire` | Demo helper: a questionnaire PDF that contradicts the form on MFA |
| `POST /api/demo/reset` | Wipe and reseed the demo data (the **Reset demo** button) |

How the API guards decisions:
- **409** when approving or adjusting a case with missing documents or open conflicts.
- **403** when anyone but a senior underwriter decides a referred case.
- **409** when a case is already approved or declined. A status guard inside the transaction stops two underwriters deciding the same case twice.

There is no sign-in in this practice project. The underwriter's name and role come from the profile menu, and the API trusts what the browser sends. A real system would take both from the authenticated user.

## Demo script (about 3 minutes)

The seed is deterministic, so these cases are always the same.

1. **Queue.** 13 cases are auto-approve ready. Tick the group header, check the total in the selection bar, review and approve. Try **Undo** on the toast.
2. **Explain a price.** Open **Willow Health** (Refer, 90, £3,360). Read **Why this score**, then switch MFA on in **What-if**: it drops to High at £2,928.
3. **Price context.** See where the premium sits against similar past policies and how many of them claimed.
4. **Conflict.** Open **Harbourlight Health**. Approve is locked: the questionnaire says there is no MFA, the form says there is. Taking the questionnaire's value shows the re-price from £6,420 to £7,500 before you confirm. Resolve it and approval unlocks.
5. **Missing documents.** **Lantern Clinic** has neither document, so it cannot be approved. Upload one, or use the sample questionnaire link on a low-risk case to create a conflict.
6. **Referral.** **Copperleaf Tutor** shows "Awaiting senior decision" with the referral reason. Switch to **Senior** in the profile menu to decide it.
7. **Decline** a case with a reason and see it in the decision log.

Press **Reset demo** in the header to start again (the same as `npm run db:seed`).

Keyboard shortcuts in the queue: `j`/`k` move, `Enter` opens, `x` selects a ready case, `/` searches, `Esc` clears the selection.

## Secrets

No keys are committed. `.env` files are git-ignored; only `.env.example` files with empty values are tracked. The frontend holds no secrets: it calls the backend, and only the backend reads `ANTHROPIC_API_KEY`.
