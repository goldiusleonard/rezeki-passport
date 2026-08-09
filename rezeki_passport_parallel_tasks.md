# Rezeki Passport — Parallel Work Split (4 People)

Goal: let 4 people build simultaneously with zero dependency waiting. This works by fixing the JSON contracts (already defined in the plan, Sections 8 and 10) on Day 1 as the shared interface. Every person then codes against those fixed contracts using mock/sample data, instead of waiting for a teammate's real implementation. Integration happens at the end of each day, not continuously.

**Shared contracts to lock first (30 min, all 4 people together):**

- Transaction schema (Section 8.3)
- Evidence file schema (Section 8.2)
- Commitment schema (Section 8.4)
- Passport summary schema (Section 8.5)
- Agent output contracts (Section 10.1–10.4)
- API endpoint list (Section 4, Phase 2)

Once locked, nobody waits on anybody — each person mocks the other three tracks' outputs using sample JSON and swaps in the real thing at integration points.

---

## Person 1: Frontend & UX

**Owns:** All 8 screens, dashboard visuals, and demo polish. Builds entirely against the fixed contracts and static/mock JSON — never blocked on backend or AI being done.

Tasks:

- Onboarding and consent screen (work type, language, goal selection)
- Upload evidence screen (CSV, image, manual cash entry)
- Transaction review/correction screen (edit AI-extracted records)
- Income Passport dashboard (monthly/weekly trend charts, source breakdown, proof confidence, consistency indicator, missing-evidence alert)
- Cashflow warning screen (green/yellow/red risk, commitment entry form)
- Smart Rezeki Split screen (adjustable allocation sliders)
- Passport sharing settings screen (field toggles, expiry, revoke)
- Receiver QR view page (summary-only, disclaimer, view log)
- Wire real API calls in at integration checkpoints, replacing mock data with live endpoints

Works from: sample JSON fixtures for every contract (create these once at kickoff, share with everyone).

---

## Person 2: Backend, Data & Infrastructure

**Owns:** Database, API layer, file storage, auth/consent logging, and share-link infrastructure. Builds the real endpoints that Person 1 mocks against; does not need AI agents to exist yet — accepts and stores whatever JSON shape the contracts specify, using stub/random data where an agent hasn't produced real output yet.

Tasks:

- Set up DB (Supabase/Postgres) with tables: users, consent_logs, evidence_files, extracted_transactions, user_confirmed_transactions, commitments, passport_summaries, share_links, agent_runs
- File storage for uploaded evidence (Supabase Storage/S3/local)
- API endpoints: `/api/users`, `/api/consent`, `/api/evidence/upload`, `/api/transactions` (GET/PATCH), `/api/passport/share-link`, `GET /share/:token`
- Consent logging and data-deletion endpoint
- QR code generation and share-link expiry/revoke logic
- Agent run logger (`agent_runs` table) so Person 3/4's agents have somewhere to write outputs
- Seed script for the Aiman demo dataset

Works from: the same locked contracts — treats every agent as a black box that returns JSON matching Section 10's contracts.

---

## Person 3: AI Extraction & Classification Agents

**Owns:** The first half of the agent pipeline — turning raw evidence into a clean, deduplicated transaction ledger. Runs standalone on sample CSVs/screenshots; doesn't need the real backend or frontend, just local sample files and the contract shapes.

Tasks:

- Document Parsing Agent (OCR/CSV/screenshot → structured transactions, Section 10.1 contract)
- Transaction Normalisation Agent (unify into common schema, Section 8.3)
- Income Classification Agent (gig/micro-sale/service/cash/refund/internal-transfer/duplicate/unknown, Section 10.2 contract)
- Duplicate and Proof Confidence Agent (matching rules by amount/source/date proximity/description similarity; proof confidence formula, Section 9.5)
- Unit tests against sample bank CSV + gig payout screenshot + QR receipt
- Deliver as a callable function/service that takes evidence files and returns confirmed transactions + proof confidence — pluggable into Person 2's API later

Works from: sample evidence files (create 3–4 fake CSVs/screenshots at kickoff) — no dependency on live storage.

---

## Person 4: AI Analysis, Forecasting, Passport & Compliance Agents

**Owns:** The second half of the agent pipeline — turning a transaction ledger into insight, forecast, split, and a shareable passport, plus the compliance layer. Runs standalone on a **sample pre-built transaction ledger** (mock output shaped like Person 3's contract) so there's no wait on Person 3 finishing first.

Tasks:

- Income Pattern Analysis Agent (average monthly/median weekly income, volatility, source diversity, best earning days, data completeness — Section 9.1–9.4)
- Cashflow Forecast Agent (7/14/30-day shortfall formula, green/yellow/red risk, Section 9.6)
- Smart Rezeki Split Agent (base split + adjustments for risk/volatility/work type, Section 9.7)
- Passport Generation Agent (summary card, plain-language explanation, receiver view — Section 10.3 contract)
- Privacy and Compliance Agent (banned-claim checker + rewrite rules, Section 10.4)
- Demo script and Aiman persona narrative (Section 14) — since this person understands the full output story best

Works from: a mock transaction ledger JSON matching Section 8.3's schema (build it at kickoff, independent of Person 3's real extraction).

---

## Appendix A: Database Schema (Person 2)

Postgres/Supabase DDL. Build this exactly as written on Day 1 so the JSON contracts stay consistent everywhere.

```sql
CREATE TABLE users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'BM',       -- 'BM' | 'EN'
  location TEXT,
  work_types TEXT[] NOT NULL DEFAULT '{}',
  goal TEXT,                                  -- rental_or_microfinance_discussion, etc.
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE consent_logs (
  consent_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  consent_text TEXT NOT NULL,
  purpose TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE evidence_files (
  evidence_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  file_type TEXT NOT NULL,                    -- csv | image | pdf
  evidence_type TEXT NOT NULL,                -- bank_statement | gig_payout_screenshot | qr_receipt | cash_log
  storage_path TEXT NOT NULL,
  upload_date DATE NOT NULL DEFAULT current_date,
  period_start DATE,
  period_end DATE,
  status TEXT NOT NULL DEFAULT 'uploaded'     -- uploaded | parsed | failed
);

CREATE TABLE extracted_transactions (
  transaction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  evidence_id UUID REFERENCES evidence_files(evidence_id) ON DELETE SET NULL,
  date DATE NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'MYR',
  direction TEXT NOT NULL,                    -- inflow | outflow | unknown
  source_type TEXT NOT NULL,                  -- gig_platform | duitnow_qr_sale | bank_transfer | cash_log | e_wallet
  proof_type TEXT,                            -- screenshot | csv | manual
  classification TEXT,                        -- gig_income | micro_sale_income | service_income | cash_income | refund | internal_transfer | loan_received | duplicate | unknown
  description TEXT,
  confidence NUMERIC(4,3),
  duplicate_group_id UUID,
  included_in_income BOOLEAN NOT NULL DEFAULT true,
  user_confirmed BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE user_confirmed_transactions (
  transaction_id UUID PRIMARY KEY REFERENCES extracted_transactions(transaction_id) ON DELETE CASCADE,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE commitments (
  commitment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  due_date DATE NOT NULL,
  recurring BOOLEAN NOT NULL DEFAULT false,
  frequency TEXT                               -- weekly | monthly | none
);

CREATE TABLE passport_summaries (
  passport_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  average_monthly_income NUMERIC(12,2),
  median_weekly_income NUMERIC(12,2),
  income_consistency TEXT,                    -- low | medium | medium_high | high
  income_volatility TEXT,                     -- low | medium | high
  proof_confidence NUMERIC(4,3),
  main_sources TEXT[],
  raw_transactions_shared BOOLEAN NOT NULL DEFAULT false,
  disclaimer TEXT NOT NULL DEFAULT 'This is an income evidence summary, not a credit score or loan approval.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE share_links (
  share_token UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passport_id UUID NOT NULL REFERENCES passport_summaries(passport_id) ON DELETE CASCADE,
  share_mode TEXT NOT NULL DEFAULT 'basic',    -- basic | rental | cooperative | custom
  fields_shared TEXT[] NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ,
  revoked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_viewed_at TIMESTAMPTZ
);

CREATE TABLE agent_runs (
  run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL,                    -- e.g. 'document_parsing', 'income_classification'
  input_ref TEXT,
  output_json JSONB,
  confidence NUMERIC(4,3),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## Appendix B: API Endpoint Specifications (Person 2)

All request/response bodies use the schemas above. Person 1 mocks these exact shapes until endpoints are live.

**POST /api/users** — create user profile
Request: `{ "name": "Aiman", "language": "BM", "location": "Shah Alam", "work_types": ["delivery_rider","weekend_food_seller"], "goal": "rental_or_microfinance_discussion" }`
Response: `201 { "user_id": "user_001", ...same fields, "created_at": "2026-06-12T10:00:00+08:00" }`

**POST /api/consent** — log consent
Request: `{ "user_id": "user_001", "consent_text": "I agree to share my uploaded evidence for analysis.", "purpose": "income_analysis" }`
Response: `201 { "consent_id": "con_001", "consented_at": "2026-06-12T10:01:00+08:00" }`

**POST /api/evidence/upload** — upload a file (multipart)
Request: multipart form with `file`, `user_id`, `evidence_type`
Response: `201 { "evidence_id": "ev_001", "status": "uploaded" }`

**POST /api/evidence/extract** — trigger AI extraction on an uploaded file
Request: `{ "evidence_id": "ev_001" }`
Response: `200` → Document Parsing Agent contract (see Section 10.1 in the main plan), e.g. `{ "document_type": "bank_statement", "date_range": {"start":"2026-03-01","end":"2026-03-31"}, "transactions": [ ... ], "warnings": [] }`

**GET /api/transactions?user_id=user_001** — list transactions
Response: `200 { "transactions": [ <transaction objects>, ... ] }`

**PATCH /api/transactions/:id** — user correction
Request: `{ "amount": 130.00, "classification": "gig_income", "user_confirmed": true }`
Response: `200 { <updated transaction object> }`

**POST /api/analysis/income** — run Income Pattern Analysis Agent
Request: `{ "user_id": "user_001", "period_start": "2026-01-01", "period_end": "2026-03-31" }`
Response: `200 { "average_monthly_income": 2740.00, "median_weekly_income": 635.00, "volatility": "medium", "source_diversity": 3, "best_earning_days": ["Fri","Sat","Sun"], "data_completeness": 0.87 }`

**POST /api/analysis/cashflow** — run Cashflow Forecast Agent
Request: `{ "user_id": "user_001", "current_cash": 300.00, "horizon_days": 14 }`
Response: `200 { "expected_income": 520.00, "upcoming_commitments": 700.00, "shortfall": 180.00, "risk_level": "yellow", "suggested_daily_reserve": 26.00 }`

**POST /api/rezeki-split** — run Smart Rezeki Split Agent
Request: `{ "user_id": "user_001", "amount_received": 100.00 }`
Response: `200 { "usable_cash": 65.00, "emergency_fund": 10.00, "maintenance_reserve": 8.00, "tax_reserve": 7.00, "protection_reminder": 5.00, "instalment_buffer": 5.00 }`

**POST /api/passport/generate** — run Passport Generation Agent
Request: `{ "user_id": "user_001", "period_start": "2026-01-01", "period_end": "2026-03-31" }`
Response: `201` → Passport Generation Agent contract (Section 10.3), e.g. `{ "passport_id": "pass_001", "summary_title": "Rezeki Passport Summary", "plain_language_summary": "...", "key_metrics": {...}, "receiver_disclaimer": "...", "hidden_fields": ["raw_transactions"] }`

**POST /api/passport/share-link** — create a QR share link
Request: `{ "passport_id": "pass_001", "share_mode": "rental", "fields_shared": ["average_monthly_income","income_consistency","proof_confidence"], "expires_in_days": 14 }`
Response: `201 { "share_token": "tok_abc123", "qr_url": "https://app.rezekipassport.my/share/tok_abc123", "expires_at": "2026-06-26T10:00:00+08:00" }`

**GET /share/:token** — receiver view
Response: `200` → filtered passport summary containing only `fields_shared`, plus `disclaimer` always included; `404` if revoked or expired.

**DELETE /api/share-links/:token** — revoke link
Response: `200 { "revoked": true }`

**DELETE /api/users/:id/data** — full data deletion
Response: `200 { "deleted": true, "removed": ["evidence_files","extracted_transactions","passport_summaries","share_links"] }`

**POST /api/commitments** / **GET /api/commitments?user_id=...** — manage bills/instalments
Request (POST): `{ "user_id": "user_001", "name": "Motorbike instalment", "amount": 280.00, "due_date": "2026-06-20", "recurring": true, "frequency": "monthly" }`
Response: `201 { "commitment_id": "com_001", ... }`

---

## Appendix C: Screens & Mockups (Person 1)

Text wireframes — enough to build against without waiting for a designer.

**1. Onboarding & Consent**
```
┌─────────────────────────────────────┐
│  Rezeki Passport                     │
│  "No payslip, still provable."       │
│                                       │
│  What type of work do you do?        │
│  [ Delivery rider ▾ ]                │
│                                       │
│  How do you receive income?          │
│  [x] Gig payout [x] QR sales [ ] Cash │
│                                       │
│  What's this for?                    │
│  [ Rental / financing discussion ▾ ] │
│                                       │
│  Language: ( BM ) ( EN )             │
│                                       │
│  [ ] I consent to my evidence being   │
│      analysed to build my passport   │
│                                       │
│         [ Continue ]                 │
└─────────────────────────────────────┘
```

**2. Upload Income Evidence**
```
┌─────────────────────────────────────┐
│  Upload your income evidence         │
│                                       │
│  ┌───────────────┐ ┌───────────────┐ │
│  │  📄 Bank CSV   │ │ 📷 Screenshot │ │
│  └───────────────┘ └───────────────┘ │
│  ┌───────────────┐                   │
│  │ ✍️ Manual cash │                   │
│  └───────────────┘                   │
│                                       │
│  Uploaded:                           │
│  • bank_march.csv        [Parsed]    │
│  • gig_payout.png        [Parsing…]  │
│                                       │
│         [ Continue to review ]       │
└─────────────────────────────────────┘
```

**3. Review Extracted Transactions**
```
┌─────────────────────────────────────┐
│  Review your income records          │
│                                       │
│  Date       Amount   Source   Conf.  │
│  03/03  RM128.50  Gig payout  91% ✅ │
│  03/05  RM85.00   QR sale     88% ✅ │
│  03/06  RM128.50  Bank xfer   64% ⚠️ │
│         (possible duplicate)         │
│                                       │
│  [ Edit ]  [ Confirm all ]           │
└─────────────────────────────────────┘
```

**4. Income Passport Dashboard**
```
┌─────────────────────────────────────┐
│  Your Rezeki Passport                │
│                                       │
│  Avg monthly income   RM2,740        │
│  Median weekly        RM635          │
│  Proof confidence     ▓▓▓▓▓▓▓▓░░ 82% │
│  Consistency          Medium-high    │
│                                       │
│  [ Monthly trend chart ]             │
│  [ Source breakdown pie: Gig 45%,    │
│    QR 33%, Cash 22% ]                │
│                                       │
│  ⚠ 1 month has incomplete evidence   │
└─────────────────────────────────────┘
```

**5. Cashflow Warning**
```
┌─────────────────────────────────────┐
│  Cashflow check — next 14 days       │
│                                       │
│  Expected income      RM520          │
│  Upcoming commitments RM700          │
│  Possible shortfall   RM180  🟡      │
│                                       │
│  Suggested: reserve RM26/day for 7d  │
│                                       │
│  [ + Add commitment ]                │
└─────────────────────────────────────┘
```

**6. Smart Rezeki Split**
```
┌─────────────────────────────────────┐
│  You received RM100 today            │
│                                       │
│  Usable cash        RM65  [────────] │
│  Emergency fund      RM10 [──]       │
│  Vehicle maintenance RM8  [──]       │
│  Tax/record reserve  RM7  [──]       │
│  Protection reminder RM5  [─]        │
│  Instalment buffer   RM5  [─]        │
│                                       │
│  [ Adjust ]        [ Looks good ]    │
└─────────────────────────────────────┘
```

**7. Passport Sharing Settings**
```
┌─────────────────────────────────────┐
│  Share your passport                 │
│                                       │
│  Share mode: ( Basic )( Rental )     │
│              ( Cooperative )( Custom)│
│                                       │
│  Fields to include:                  │
│  [x] Avg income  [x] Consistency     │
│  [ ] Raw transactions (hidden)       │
│                                       │
│  Link expires in: [ 14 days ▾ ]      │
│                                       │
│  [ Generate QR ]   [ Revoke link ]   │
└─────────────────────────────────────┘
```

**8. Receiver QR View**
```
┌─────────────────────────────────────┐
│  Rezeki Passport Summary             │
│  Aiman · Jan–Mar 2026                │
│                                       │
│  Avg monthly income  RM2,500–RM3,000 │
│  Consistency         Medium-high     │
│  Main sources        Gig, QR, Cash   │
│  Proof confidence    82%             │
│  Raw transactions    Hidden          │
│                                       │
│  ⓘ This is not a credit score or     │
│    loan approval. Final decision     │
│    belongs to the receiving party.   │
└─────────────────────────────────────┘
```

---

## Appendix D: Frontend Mock Data (Person 1)

Drop these into a `mocks/` folder on Day 1 and wire screens against them before real endpoints exist.

`mocks/user.json`
```json
{
  "user_id": "user_001",
  "name": "Aiman",
  "language": "BM",
  "location": "Shah Alam",
  "work_types": ["delivery_rider", "weekend_food_seller"],
  "goal": "rental_or_microfinance_discussion",
  "created_at": "2026-06-12T10:00:00+08:00"
}
```

`mocks/evidence_files.json`
```json
[
  {
    "evidence_id": "ev_001",
    "user_id": "user_001",
    "file_type": "csv",
    "evidence_type": "bank_statement",
    "upload_date": "2026-06-12",
    "period_start": "2026-03-01",
    "period_end": "2026-03-31",
    "status": "parsed"
  },
  {
    "evidence_id": "ev_002",
    "user_id": "user_001",
    "file_type": "image",
    "evidence_type": "gig_payout_screenshot",
    "upload_date": "2026-06-12",
    "period_start": "2026-03-01",
    "period_end": "2026-03-31",
    "status": "parsed"
  }
]
```

`mocks/transactions.json`
```json
[
  {
    "transaction_id": "txn_001",
    "user_id": "user_001",
    "date": "2026-03-03",
    "amount": 128.50,
    "currency": "MYR",
    "direction": "inflow",
    "source_type": "gig_platform",
    "proof_type": "screenshot",
    "classification": "gig_income",
    "description": "weekly payout",
    "confidence": 0.91,
    "duplicate_group_id": null,
    "included_in_income": true,
    "user_confirmed": true
  },
  {
    "transaction_id": "txn_002",
    "user_id": "user_001",
    "date": "2026-03-05",
    "amount": 85.00,
    "currency": "MYR",
    "direction": "inflow",
    "source_type": "duitnow_qr_sale",
    "proof_type": "screenshot",
    "classification": "micro_sale_income",
    "description": "QR payment from customer",
    "confidence": 0.88,
    "duplicate_group_id": null,
    "included_in_income": true,
    "user_confirmed": true
  },
  {
    "transaction_id": "txn_003",
    "user_id": "user_001",
    "date": "2026-03-06",
    "amount": 128.50,
    "currency": "MYR",
    "direction": "inflow",
    "source_type": "bank_transfer",
    "proof_type": "csv",
    "classification": "duplicate",
    "description": "transfer from gig platform",
    "confidence": 0.64,
    "duplicate_group_id": "dup_grp_01",
    "included_in_income": false,
    "user_confirmed": false
  }
]
```

`mocks/income_analysis.json`
```json
{
  "average_monthly_income": 2740.00,
  "median_weekly_income": 635.00,
  "volatility": "medium",
  "source_diversity": 3,
  "best_earning_days": ["Fri", "Sat", "Sun"],
  "data_completeness": 0.87
}
```

`mocks/cashflow_forecast.json`
```json
{
  "expected_income": 520.00,
  "upcoming_commitments": 700.00,
  "shortfall": 180.00,
  "risk_level": "yellow",
  "suggested_daily_reserve": 26.00
}
```

`mocks/rezeki_split.json`
```json
{
  "usable_cash": 65.00,
  "emergency_fund": 10.00,
  "maintenance_reserve": 8.00,
  "tax_reserve": 7.00,
  "protection_reminder": 5.00,
  "instalment_buffer": 5.00
}
```

`mocks/passport_summary.json`
```json
{
  "passport_id": "pass_001",
  "user_id": "user_001",
  "period_start": "2026-01-01",
  "period_end": "2026-03-31",
  "average_monthly_income": 2740.00,
  "median_weekly_income": 635.00,
  "income_consistency": "medium_high",
  "income_volatility": "medium",
  "proof_confidence": 0.82,
  "main_sources": ["gig_platform", "duitnow_qr_sale", "cash_log"],
  "raw_transactions_shared": false,
  "disclaimer": "This is an income evidence summary, not a credit score or loan approval."
}
```

`mocks/share_link.json`
```json
{
  "share_token": "tok_abc123",
  "qr_url": "https://app.rezekipassport.my/share/tok_abc123",
  "share_mode": "rental",
  "fields_shared": ["average_monthly_income", "income_consistency", "proof_confidence"],
  "expires_at": "2026-06-26T10:00:00+08:00",
  "revoked": false
}
```

`mocks/receiver_view.json`
```json
{
  "user_name": "Aiman",
  "period": "Jan-Mar 2026",
  "average_monthly_income_range": "RM2,500-RM3,000",
  "income_consistency": "Medium-high",
  "main_sources": ["Gig payout", "QR sales", "Cash log"],
  "proof_confidence": 0.82,
  "raw_transactions_shared": false,
  "disclaimer": "This is not a credit score, loan approval, or official income certificate. It is an income evidence summary based on user-provided records."
}
```

---

## Integration Checkpoints (not continuous dependency)

- **End of Day 1:** All 4 swap real outputs for mocks where ready (e.g., Person 3's real extraction replaces Person 4's mock ledger; Person 2's real API replaces Person 1's mock JSON).
- **End of Day 2:** Full pipeline runs end-to-end once with real data; fix contract mismatches only (not logic).
- **Day 3:** Combined demo run-through, QR passport end-to-end, compliance pass on all copy.

This structure keeps each person's first two days 100% unblocked, since every task is defined against a fixed data contract rather than another person's finished work.
