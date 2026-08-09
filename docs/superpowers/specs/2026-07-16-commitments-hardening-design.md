# Commitments Hardening Design

**Date:** 2026-07-16  
**Status:** Approved in conversation (sections 1–3)  
**Scope:** All 14 pre-deploy and follow-up hardening items for the Commitments workflow  
**Approach:** Rewrite migration `004` + RPC-first mutations (Approach A)

## Problem

The Commitments workflow is implemented locally but must not ship until ownership, atomicity, schedule revision, AI consent, storage validation, and related follow-ups are fixed. Current gaps allow cross-user occurrence inserts, non-transactional schedule updates, historical edit double-counting, browser-only AI consent, and direct Storage uploads that bypass validation.

## Goals

- Apply all 14 items cleanly without breaking create / edit / pay / undo / archive / extract flows.
- Prefer database invariants and `SECURITY DEFINER` RPCs over app-only checks.
- Keep HTTP route shapes stable where possible; extend with optional fields then require in UI.
- After each phase: `npm run lint`, `npx tsc --noEmit`, `npm test`, and `npm run build` must pass.

## Non-goals

- Deploying to production as part of this work.
- Redesigning the Commitments product UX beyond accessibility, localization, AI review cues, and estimate actual-amount capture.
- Migrating unrelated tables (`income_records` lifecycle) beyond shared evidence/consent/storage fixes.

## Delivery phases

| Phase | Items | Deliverable |
|-------|-------|-------------|
| **P0** | 6, 1 | Legacy normalization + composite ownership FK/RLS in rewritten `004` |
| **P1** | 2, 7, 3, 8, 9, 12 | Atomic RPCs, read-only tables, schedule revisions, amounts, idempotency, bounded materialization |
| **P2** | 4, 5 | Server-recorded AI consent + storage/extract limits |
| **P3** | 10, 11 | Evidence pending/attached lifecycle + manual-mode file clear |
| **P4** | 13, 14 | AI confidence UX + a11y / BM localization |

## Architecture

```
Browser → Next.js API (Zod, consent, magic bytes)
        → Supabase RPC (SECURITY DEFINER, auth.uid() checks)
        → commitments / commitment_occurrences (SELECT-only for authenticated)

Browser → Next.js /api/evidence/upload|DELETE → Storage (no direct client INSERT/DELETE)
Browser → Next.js /api/extract → consent log + magic-byte gate → Gemini
```

- Authenticated clients: **SELECT-only** on `commitments` and `commitment_occurrences`.
- All mutations: RPCs that assert `auth.uid() = user_id`, lock parent rows on schedule changes, and run in a single transaction.
- API routes remain the HTTP boundary; they stop performing multi-step table writes for create/update/archive/pay.

## Schema (rewrite `supabase/migrations/004_commitment_workflow.sql`)

### Legacy normalization (item 6)

Before hard constraints:

1. Map categories: `rent→housing`, `utility→utilities_connectivity`, `loan→loan_financing`, `insurance→insurance_takaful`, `instalment→credit_bnpl`.
2. Normalize frequency: non-recurring → `none`; null/invalid recurring → `monthly`.
3. Quarantine unsafe rows (`amount <= 0`, dates outside `2000-01-01`–`2100-12-31`, unparseable values): set `archived_at = now()`, append a short migration note; do not fail the migration.
4. Relation-qualify `pg_constraint` existence checks; `VALIDATE CONSTRAINT` only after cleanup.
5. Enforce text length and `recurring = (frequency <> 'none')`.

### Ownership (item 1)

- `UNIQUE (commitment_id, user_id)` on `commitments`.
- `commitment_occurrences`:  
  `FOREIGN KEY (commitment_id, user_id) REFERENCES commitments(commitment_id, user_id) ON DELETE CASCADE`.
- RLS SELECT: `auth.uid() = user_id`. Writes removed for authenticated role (item 7).

### Column changes

**`commitments`**

| Column | Purpose |
|--------|---------|
| `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` | Optimistic concurrency |
| `schedule_effective_on DATE` | Anchor for schedule revisions (defaults to `due_date` / today rules in RPC) |
| `materialized_through DATE` | How far occurrences have been generated |
| `client_request_id UUID NULL` | Create idempotency; `UNIQUE (user_id, client_request_id)` where not null |
| `archived_at`, `amount_is_estimate`, `notes` | Already planned / present |

**`commitment_occurrences`**

| Column | Purpose |
|--------|---------|
| `scheduled_amount NUMERIC(12,2) NOT NULL` | Immutable across undo |
| `actual_amount NUMERIC(12,2) NULL` | Set on mark-paid when provided / required for estimates |
| `amount NUMERIC(12,2) NOT NULL` | Display amount kept as `COALESCE(actual_amount, scheduled_amount)` for simple selects |
| `paid_at TIMESTAMPTZ NULL` | Payment timestamp |
| `amount_is_estimate` | Reflects whether scheduled amount was estimate at materialization |

Undo clears `paid_at` and `actual_amount` only; never rewrites `scheduled_amount`.

### Consent storage (item 4)

Extend consent logging for auth users (prefer a table usable with `profiles.id`):

- `user_id`, `evidence_path`, `purpose` (`vision_extraction_income` \| `vision_extraction_commitment`), `policy_version`, `consent_text` (states Google Gemini processes the image), `consented_at`.
- Bind consent to the exact evidence path; another path requires a new consent row.

If `consent_logs` still references legacy `users(user_id)`, introduce `vision_consent_logs` (or equivalent) keyed to `profiles(id)` rather than breaking `001`.

### Pending evidence (item 10)

- On upload: record path as `pending` (`pending_evidence` or `evidence_files` with status).
- On commitment/income attach: status → `attached`.
- Cleanup: delete pending objects older than **24 hours** with no commitment/income reference (SQL function; invoke via cron or documented manual/ops call).

### Storage bucket (item 5)

- `file_size_limit` = app max upload bytes (10 MB).
- `allowed_mime_types` = `image/png`, `image/jpeg`, `image/webp`.
- Drop authenticated direct `INSERT` (and `DELETE`) on `storage.objects` for `evidence`; uploads/deletes only through Next.js API routes.
- Keep owner read as needed for signed URL generation inside those routes.

## RPCs

All: `SECURITY DEFINER`, `SET search_path = public`, assert `auth.uid()`.

| RPC | Behavior |
|-----|----------|
| `create_commitment(...)` | Insert commitment + seed occurrences through target date; honor `client_request_id` idempotency (return existing) |
| `update_commitment_schedule(...)` | `FOR UPDATE` lock; reject stale `expected_updated_at`; apply from `schedule_effective_on` (≥ today); delete unpaid ≥ effective; regenerate; **409** if future paid rows block revision |
| `archive_commitment(...)` | Set `archived_at` + clear unpaid future; idempotent if already archived |
| `mark_occurrence_paid(...)` | Idempotent; for estimates require `actual_amount`; set `paid_at` / `actual_amount` / display `amount` |
| `undo_occurrence_payment(...)` | Clear `paid_at` + `actual_amount`; restore display `amount` to `scheduled_amount`; idempotent desired state |
| `ensure_occurrences_through(commitment_id, through_date)` | Generate only missing window from `materialized_through`; **hard error** if would exceed cap (no silent 5k truncate) |

Materialization cap: explicit constant (e.g. max occurrences per call / max `through_date` horizon); GET must not silently truncate.

Schedule revision rule (item 3):

- Preserve historical occurrences before `schedule_effective_on`.
- Regenerate unpaid from effective date forward only.
- Reject when future occurrences (≥ effective) are already paid unless those payments are undone first.

## API contracts

### Commitments

- `POST /api/commitments`: optional `client_request_id` (UUID); calls `create_commitment`.
- `PATCH /api/commitments/[id]`: optional `schedule_effective_on`, `expected_updated_at`; schedule fields go through `update_commitment_schedule`.
- `DELETE /api/commitments/[id]`: `archive_commitment` (idempotent success if already archived).
- `GET /api/commitments?month=`: SELECT + `ensure_occurrences_through` for month window; paginate overdue (limit + cursor or page) rather than unbounded load; store/archive dates in Malaysia calendar terms (not UTC day-slice of timestamptz).

### Payments

- `POST .../payments`: `{ due_date, actual_amount? }`; estimates require `actual_amount`.
- `DELETE .../payments`: undo without rewriting `scheduled_amount`.
- Retries return current desired state (paid/unpaid), not spurious 404 when already in that state.

### Extract (item 4)

Request:

```json
{
  "kind": "income" | "commitment",
  "evidence_path": "...",
  "consent_confirmed": true,
  "consent_policy_version": "vision-extract-v1"
}
```

- Reject without valid version + confirmation.
- Record consent bound to path before calling Gemini.
- Recheck size + magic bytes after download; invalid/oversized → **4xx**, not empty prefill.
- Model/storage-not-found failures may still return empty manual prefill where appropriate.

### Evidence

- Upload creates pending path + signed URL.
- DELETE only after confirmation; client keeps path until success.
- Switching to manual entry clears `File`, preview URL, and deletes pending upload for the form session; save in manual mode must not upload.

## UI (P3–P4)

- **Estimates:** mark-paid prompts for actual amount (prefill scheduled).
- **AI fields:** highlight suggested values; “Needs careful review” when confidence &lt; **0.7**; show warnings + image preview; sanitize account-like digit runs from extracted names.
- **Tabs:** use Radix Tabs (or remove incomplete tab semantics); associate tabs with panels.
- **Touch:** controls ≥ 44px.
- **Errors:** field-specific messages + focus first invalid field.
- **Month nav:** clamp `2000-01` … `2100-12`.
- **i18n:** extend `en`/`bm` for commitments consent, privacy (Gemini), and key errors; use profile language.

## Item coverage checklist

| # | Item | Phase |
|---|------|-------|
| 1 | Composite ownership FK + RLS | P0 |
| 2 | Atomic create/update/archive | P1 |
| 3 | Future-effective schedule revisions | P1 |
| 4 | Server-recorded AI consent | P2 |
| 5 | Storage + extract validation | P2 |
| 6 | Migration legacy normalization | P0 |
| 7 | Read-only tables + RPC mutations | P1 |
| 8 | scheduled_amount / actual_amount / paid_at | P1 + UI |
| 9 | Idempotent create/pay/undo/archive | P1 |
| 10 | Proof-image lifecycle | P3 |
| 11 | Manual mode clears selected file | P3 |
| 12 | Bounded materialization + overdue pagination | P1 |
| 13 | AI confidence and warnings UX | P4 |
| 14 | Accessibility and BM localization | P4 |

## Local migration note

Production has not applied `004`. Greenfield applies the rewritten `004` once. If a local database already applied the old `004`, reset that DB or run a one-time repair before continuing — do not leave half-applied dual schemas.

## Testing

- Unit: schedule generation / revision windows, consent rejection, magic-byte rejection, idempotent create/pay, manual-mode no-upload.
- Regression: existing commitment tests remain green; extend coverage for new RPC-backed paths.
- Gate: lint, `tsc --noEmit`, full test suite, production build.

## Risks and mitigations

| Risk | Mitigation |
|------|------------|
| Breaking local DBs that already ran old `004` | Document reset/repair; rewrite only because prod never applied it |
| RPC privilege mistakes | Explicit `auth.uid()` in every RPC; revoke table writes from `authenticated` |
| Silent schedule truncation | Hard error + `materialized_through` incremental window |
| Consent table FK to legacy `users` | New profile-keyed consent table if needed |
| Storage policy removal breaks upload | Upload route must still succeed with session that can write via intended path (service role or retained policy only for server) |

**Storage write path clarification:** Prefer Next.js routes using the **service role** (or a dedicated server client) for Storage INSERT/DELETE after validating the user session, so authenticated browser clients cannot upload directly. Signed read URLs remain user-scoped.
