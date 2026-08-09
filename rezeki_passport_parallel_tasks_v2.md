# Rezeki Passport — Parallel Work Split v2 (Profile-Based Pivot)

**Date:** 16 July 2026 · **D-Day:** Saturday 18 July 2026 (Codex Community Hackathon KL)

## 0. What changed from v1

v1 was a single-persona guided flow (onboarding → upload → review → dashboard → share). v2 pivots to a **real multi-user product**:

| Area | v1 (current repo) | v2 (this plan) |
|---|---|---|
| Identity | Cookie with `user_id`, no auth | **Login + signup** (Supabase Auth), one profile per account |
| Evidence | CSV / image / PDF / manual | **Images only** (PNG/JPG/WEBP) for both income and commitment proofs |
| Core pages | 8-step guided flow | **Dashboard · Upload Income · Income History · Upload Commitment (+ history)** |
| Data model | `extracted_transactions` from parsed documents | **`income_records`** — one record per proof image, user-confirmed at entry |
| Aggregation | Quarterly passport period | **Per-profile monthly aggregation** of income and commitments |
| Store | In-memory (Supabase optional) | **Supabase required** (Auth + Postgres + Storage + RLS) |

**What we keep and reuse (do not rebuild):** shadcn/ui component library, `src/contracts` Zod pattern, `src/config` centralised settings, the agents in `src/agents` (income-pattern, cashflow-forecast, rezeki-split, passport-generation, privacy-compliance all still apply — they just read from `income_records` now), the passport QR share flow (`/share-settings`, `/share/[token]`), `agent_runs` logging, and the vitest setup.

**What gets retired:** CSV/PDF parsing path in `document-parsing.ts` (park it — bank CSV corroboration becomes a roadmap slide), the `USE_MOCKS` client mode for core pages (auth makes it awkward; keep mocks only for unit tests), and the Aiman-name magic mapping in `createUser`.

> ⚠️ **Next.js 16 warning (from our own AGENTS.md):** APIs and conventions differ from training data. Before writing auth middleware or route handlers, read the relevant guide in `node_modules/next/dist/docs/`. Prefer the **layout-guard** approach for route protection (works regardless of middleware API changes): check the Supabase session in `app/(app)/layout.tsx` and redirect to `/login` if absent.

---

## 1. Day 0 kickoff — all 4 together (60–90 min, do this before coding)

1. **Lock the v2 contracts** (Section 2) into `src/contracts`. After this, changes require all four to agree.
2. **Person 2** creates the Supabase project, enables email/password auth (disable email confirmation for the demo), applies migration `002_profiles_income.sql` (Section 3), creates the private `evidence` storage bucket with owner-only policies, and shares `.env.local` values with the team.
3. **Person 1** commits updated mock fixtures matching the v2 contracts (used by unit tests and for building screens before endpoints land).
4. **Person 3** produces 6–8 **sample proof images** (gig payout screenshot, DuitNow QR receipt, e-wallet receipt, handwritten cash note photo, bill/instalment notice, rental slip). These are his test set AND the demo props. Keep them in `src/mocks/sample-evidence/`.
5. **Person 4** writes the demo dataset spec: 3 months of income + commitments for two accounts — **Aiman** (rider + weekend seller, healthy coverage) and one thin account to show cold-start messaging.

---

## 2. Locked v2 contracts (`src/contracts`)

### 2.1 Profile (`profile.ts`)
```ts
{
  id: string,               // = auth.users.id
  name: string,
  language: "BM" | "EN",
  location?: string,
  work_types: string[],
  goal?: string,
  created_at: string
}
```

### 2.2 Income record (`income.ts`) — replaces Transaction as the primary entity
```ts
{
  income_id: string,
  user_id: string,
  occurred_on: string,          // date the income was received
  amount: number,               // MYR, > 0
  source_type: "gig_platform" | "duitnow_qr_sale" | "bank_transfer" | "e_wallet" | "cash",
  description?: string,
  proof_image_path: string | null,  // storage path; null only for manual cash entry
  ai_extracted: boolean,        // true if fields were prefetched from the image
  confidence: number | null,    // extraction confidence 0–1, null for manual
  possible_duplicate_of?: string | null,
  created_at: string
}
```

### 2.3 Commitment v2 (`commitment.ts` — extend existing)
```ts
{
  commitment_id: string,
  user_id: string,
  name: string,
  category: "instalment" | "rent" | "utility" | "loan" | "insurance" | "other",
  amount: number,
  due_date: string,
  recurring: boolean,
  frequency: "weekly" | "monthly" | "none" | null,
  proof_image_path: string | null,   // NEW — bill/agreement photo
  status: "upcoming" | "paid" | "overdue",  // NEW
  created_at: string
}
```

### 2.4 Monthly summary (`summary.ts`) — the dashboard contract
```ts
// GET /api/summary/monthly?months=6
{
  months: [{
    month: "2026-05",              // YYYY-MM
    income_total: number,
    income_count: number,
    income_by_source: Record<string, number>,
    commitment_total: number,       // commitments due that month (recurring expanded)
    commitment_count: number,
    net: number,                    // income_total - commitment_total
    coverage_ratio: number | null,  // income_total / commitment_total; null if no commitments
    coverage_level: "green" | "yellow" | "red" | "none"  // ≥1.2 / 1.0–1.2 / <1.0
  }],
  totals: { avg_monthly_income: number, best_month: string, worst_month: string,
            months_with_records: number, proof_coverage: number }  // % of records with images
}
```

### 2.5 Extraction agent output (`agents.ts` — extend)
```ts
// POST /api/extract  { kind: "income" | "commitment", evidence_path: string }
// Income prefill:
{ kind: "income", prefill: { occurred_on?, amount?, source_type?, description? },
  confidence: number, warnings: string[] }
// Commitment prefill:
{ kind: "commitment", prefill: { name?, category?, amount?, due_date?, recurring? },
  confidence: number, warnings: string[] }
```
Rules: extraction **never writes to the DB**. It only prefills the form; the user edits and confirms. If no vision key is configured, return empty prefill with warning `"manual_entry"` — the form still works.

---

## 3. Migration `supabase/migrations/002_profiles_income.sql` (Person 2)

```sql
-- Profiles keyed to Supabase Auth
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'BM',
  location TEXT,
  work_types TEXT[] NOT NULL DEFAULT '{}',
  goal TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS income_records (
  income_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  occurred_on DATE NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  source_type TEXT NOT NULL,
  description TEXT,
  proof_image_path TEXT,
  ai_extracted BOOLEAN NOT NULL DEFAULT false,
  confidence NUMERIC(4,3),
  possible_duplicate_of UUID REFERENCES income_records(income_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON income_records (user_id, occurred_on);

ALTER TABLE commitments
  ADD COLUMN IF NOT EXISTS proof_image_path TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'upcoming',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Row Level Security: every table is owner-only
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE commitments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own profile"  ON profiles       FOR ALL USING (auth.uid() = id);
CREATE POLICY "own income"   ON income_records FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "own commit"   ON commitments    FOR ALL USING (auth.uid() = user_id);

-- Monthly aggregation view (income side; commitments aggregated in the endpoint
-- because recurring expansion is easier in TypeScript)
CREATE OR REPLACE VIEW v_monthly_income AS
SELECT user_id,
       to_char(occurred_on, 'YYYY-MM') AS month,
       SUM(amount) AS income_total,
       COUNT(*)    AS income_count
FROM income_records
GROUP BY user_id, to_char(occurred_on, 'YYYY-MM');
```

**Storage policies (evidence bucket, private):** path convention `\{user_id\}/\{uuid\}.\{ext\}`; policy allows `select/insert/delete` only where the first path segment equals `auth.uid()`. Serve images to the UI via short-lived **signed URLs** — never public URLs.

---

## 4. API endpoints v2 (Person 2 builds, Person 1 consumes)

Priority order — build top-down:

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout` | Thin wrappers over Supabase Auth (or call supabase-js directly from client — Person 2 decides once, Day 0) |
| `GET/PATCH /api/profile` | Current user's profile (from session, never from query param) |
| `POST /api/evidence/upload` | **Images only**: accept `image/png`, `image/jpeg`, `image/webp`; reject everything else server-side; store in `evidence/\{uid\}/...`; return `\{ evidence_path, signed_url \}` |
| `POST /api/extract` | Person 3's vision prefill (Section 2.5) |
| `POST /api/income`, `GET /api/income?month=YYYY-MM`, `PATCH/DELETE /api/income/:id` | Create / list (month filter) / edit / delete income records |
| `POST /api/commitments`, `GET /api/commitments?month=`, `PATCH /api/commitments/:id` | Same for commitments (PATCH covers mark-as-paid) |
| `GET /api/summary/monthly?months=6` | Section 2.4 contract — dashboard's single data source |
| `POST /api/passport/generate`, `POST /api/passport/share-link`, `GET /share/:token`, `DELETE /api/share-links/:token` | **Adapt existing** routes to read from `income_records` and the session user |
| `DELETE /api/profile/data` | Full deletion incl. storage objects (privacy demo moment) |

**Breaking change to enforce everywhere:** `user_id` comes from the **session**, never from query params or request bodies. Every existing route currently trusting `user_id` in the request must be fixed — this is the #1 thing judges poke at in an auth'd app.

Update `src/config/storage.ts`: `allowedMimeTypes = ["image/png","image/jpeg","image/webp"]`, `allowedExtensions = [".png",".jpg",".jpeg",".webp"]`, keep 10 MB cap. Compress client-side before upload (phone photos are 4–8 MB).

---

## 5. Person-by-person split

Ownership domains stay the same as v1 so nobody switches expertise.

### Person 1 — Frontend & UX

Route structure: `app/(auth)/login`, `app/(auth)/signup`, `app/(app)/...` for everything else, with the session guard in `app/(app)/layout.tsx`.

1. **Login / Signup pages** — email + password, BM-first labels, friendly errors. Signup collects name, work types, language (feeds `profiles`). Reuse onboarding page's form pieces.
2. **AppShell rework** — logged-in nav: Dashboard · Income · Commitments · Passport · Logout. Show profile name + avatar initial.
3. **Dashboard** (rebuild around `GET /api/summary/monthly`):
   - Month selector (default: current month)
   - Income vs commitments grouped bar chart (last 6 months, recharts — already installed)
   - This month: income total, commitment total, **net**, coverage badge (green/yellow/red)
   - "Upcoming commitments" strip: next 3 due, with "due in X days"
   - Income-by-source mini breakdown
   - Cold-start state: "Passport strength: building — add records to strengthen"
4. **Upload New Income page** (`/income/new`) — the money screen:
   - Step 1: photo picker (camera on mobile) → uploads → shows preview
   - Step 2: "Reading your proof…" → form **prefilled** by `/api/extract` with a confidence label (Strong proof / Needs check — no raw percentages)
   - Step 3: user edits, confirms, saves. Manual cash entry = same form, skip photo.
   - Duplicate warning banner when API returns `possible_duplicate_of`.
5. **Income History page** (`/income`) — list grouped by month, month filter, each row: date, amount, source chip, proof thumbnail (signed URL), edit/delete. Monthly subtotal header per group.
6. **Upload New Commitment page** (`/commitments/new`) — same photo→prefill→confirm pattern; fields: name, category, amount, due date, recurring toggle. Plus a simple commitments list page with mark-as-paid.
7. **Wire the existing passport/share screens** to the session user (mostly plumbing).

Build order = the order above. Sliders/animations are out of scope until D-Day morning.

### Person 2 — Backend, Auth & Infrastructure

1. Supabase project + email/password auth (email confirmation OFF for demo) + `@supabase/ssr` client helpers (server + browser). Check `node_modules/next/dist/docs/` for Next 16 cookie/session conventions **before** writing this.
2. Migration 002 (Section 3) + storage bucket + RLS + storage policies.
3. Rewrite `src/services` Supabase-first. Keep the memory store only as a test double behind the same service interface so Person 3/4's vitest suites still run offline.
4. Endpoints in Section 4 priority order. Session-derived `user_id` everywhere.
5. `GET /api/summary/monthly` — expand recurring commitments into each month in range; compute coverage; this endpoint is the dashboard, so contract-test it against Section 2.4.
6. **Seed script v2** (`scripts/seed-aiman.ts`): create two auth users (`aiman@demo.my` / known password, plus the thin account), 3 months of income records with real sample images uploaded to storage, commitments incl. one recurring motorbike instalment. This is also the **demo fallback** — if live extraction fails on stage, Aiman's account already tells the full story.
7. Deploy to Vercel by **end of Day 1** (QR must work on judges' phones). Env vars in Vercel, `NEXT_PUBLIC_APP_URL` set to the deployed URL.

### Person 3 — AI Extraction (vision)

CSV parsing is retired; the whole job is now **image → prefill**, which is a better demo anyway.

1. **Income proof extractor** — vision LLM call (key already scaffolded via `OPENAI_API_KEY` in `src/config/env.ts`): prompt returns strict JSON `\{ occurred_on, amount, source_type, description, confidence \}`. Constrain to the 3–4 sample formats from kickoff; detect source type from visual cues (gig app layout, DuitNow QR receipt, e-wallet).
2. **Commitment proof extractor** — second prompt template for bills/instalment notices: `\{ name, category, amount, due_date, recurring \}`.
3. **Guardrails:** temperature 0, Zod-validate the model output against Section 2.5, clamp absurd values (amount > RM50k → warning), strip anything that looks like an account number from `description`. On any failure return empty prefill + `manual_entry` warning — the app must never block on the model.
4. **Duplicate detector** (deterministic, no LLM): on income save, flag same user + same amount + date within ±1 day → return `possible_duplicate_of`. Unit test it.
5. **Confidence policy:** map model confidence to the two UI labels; anything < 0.7 forces "Needs check" styling.
6. Deliver as pure functions `extractIncomeFromImage(buffer)` / `extractCommitmentFromImage(buffer)` in `src/agents`, with vitest fixtures using the kickoff sample images. Person 2 wires them into `/api/extract`.
7. **Escalation rule:** if handwriting/cash-note extraction is unreliable by mid-Day 1, drop it — cash entries go manual-only and the demo uses printed receipts. Say so, don't sink time.

### Person 4 — Insights, Passport & Demo

1. **Monthly aggregation logic** (pair with Person 2 on `/api/summary/monthly`): recurring expansion, coverage ratio thresholds (green ≥ 1.2, yellow 1.0–1.2, red < 1.0), proof-coverage metric.
2. **Adapt `income-pattern.ts` and `passport-generation.ts`** to read `income_records`: avg monthly income, consistency, source diversity, proof confidence now = share of records with images × mean extraction confidence. Passport period = "last 3 full months".
3. **Cashflow check v2** (`cashflow-forecast.ts`): expected income (trailing average) vs commitments due in the next 30 days → shortfall + risk level; surface as a dashboard card, not a separate page, unless time allows.
4. **Rezeki Split hook** (stretch): after confirming an income record, show a one-tap split suggestion using the existing `rezeki-split.ts`.
5. **Compliance pass**: run `privacy-compliance.ts` banned-claims checker over every user-facing string on the new pages (no "approved", "eligible", "credit score"); receiver view keeps banded ranges + non-removable disclaimer.
6. **Demo script & pitch deck** (Person 1 polishes visuals): 5-minute flow — signup live → snap a receipt → watch prefill → confirm → dashboard updates → switch to Aiman's seeded account for the rich 3-month view → generate passport → **judge scans QR** → deletion button finale. Q&A appendix: forgery answer (proof-coverage + confidence tiers + roadmap: bank CSV corroboration and platform APIs), monetization answer (B2B2C).

---

## 6. Suggested features (prioritised)

**In the demo (already covered above):**
1. **Snap-to-prefill** — photo of proof → AI fills the form → user confirms. The core magic moment; also the responsible-AI story (human confirms everything).
2. **Monthly coverage badge** — income ÷ commitments per month, green/yellow/red. Turns raw aggregation into a feeling ("this month you're safe").
3. **Upcoming commitments strip** — "Motorbike instalment RM280 due in 4 days." The single most useful thing for a gig worker day-to-day.
4. **Duplicate proof warning** — same amount + date already recorded.
5. **Passport QR share** — keep it; it's still the climax and the differentiator.

**Stretch (Day 2, only if green across the board):**
6. Rezeki Split suggestion on each confirmed income.
7. **Record streak / passport strength** — "3 months of consistent records" gamifies the habit that makes the passport valuable.
8. BM/EN toggle — `src/i18n` scaffold exists; BM demo lands hard with local judges.
9. Monthly statement export (simple print-friendly page beats PDF generation under time pressure).

**Roadmap slide only (do not build):**
10. Bank CSV corroboration (moved here by the image-only decision — name the trade-off honestly).
11. Direct platform payout API verification; verified-badge tiers.
12. PERKESO Self-Employment scheme / i-Saraan contribution nudges from the Split screen.
13. WhatsApp bot entry ("send your receipt photo to this number") — the most realistic acquisition channel for this user base.

---

## 7. Timeline & integration checkpoints

**Today, 16 July (Day 1):** kickoff (Section 1) → parallel build. Checkpoint 6 pm: auth works end-to-end, upload stores an image, `/api/extract` returns a prefill on at least one sample image, dashboard renders from a stubbed summary. Deployed URL live. Swap mocks → real endpoints wherever both sides are ready.

**17 July (Day 2):** morning — finish golden path (signup → income upload with prefill → history → dashboard → commitment → passport QR). Checkpoint 1 pm: full run-through on the deployed URL with a phone. Afternoon — stretch features only if the golden path is green; otherwise polish, seed data richness, deck. Evening — full rehearsal ×2, including the extraction-failure fallback (Aiman's seeded account).

**18 July (D-Day):** code freeze mid-morning. Three timed rehearsals: normal, no-network fallback (screen-record a backup video of the full flow tonight — last-resort insurance), and Q&A drill on forgery + monetization.

**Top risks:** vision extraction flaky on stage (P3 — constrain formats; P2 — seeded fallback account), Next 16 auth/session surprises (P2 — read bundled docs first, layout-guard not middleware), scope creep (all — golden path is law; stretch list is the only sanctioned extra work), phone photos too large/slow (P1 — client-side compression), RLS misconfiguration exposing data (P2 — test with two accounts before Day 1 ends).

---

*Contracts live in `src/contracts` and are the single source of truth. If reality forces a contract change, it costs a 5-minute all-hands, not a Slack message.*
