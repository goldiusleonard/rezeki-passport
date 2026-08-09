# Commitments Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the Commitments workflow so all 14 security/correctness items land cleanly before deployment without breaking create/edit/pay/undo/archive/extract.

**Architecture:** Rewrite `supabase/migrations/004_commitment_workflow.sql` with legacy cleanup, composite ownership, occurrence amounts, and `SECURITY DEFINER` RPCs. Next.js API routes validate input and call RPCs; authenticated clients are SELECT-only on commitment tables. Evidence uploads use a server service-role Storage client; AI extract requires server-recorded consent and magic-byte checks.

**Tech Stack:** Next.js 16, Supabase (Postgres + Storage + RLS), Zod, Vitest, React 19, existing `@/components/ui/tabs` (Radix).

**Spec:** `docs/superpowers/specs/2026-07-16-commitments-hardening-design.md`

## Global Constraints

- Prefer database invariants and RPCs over app-only checks.
- Keep HTTP route shapes stable; extend with optional fields then require in UI.
- Consent policy version string is exactly `vision-extract-v1`.
- AI review threshold is confidence `< 0.7`.
- Pending evidence TTL is **24 hours**.
- Materialization must **hard-error** past the occurrence cap (no silent truncate at 5000).
- Storage max upload is `10 * 1024 * 1024` bytes; MIME: png/jpeg/webp.
- Month navigation clamp: `2000-01` … `2100-12`.
- After each task: `npm test` for touched tests; after P1 and at end: `npm run lint && npx tsc --noEmit && npm test && npm run build`.
- Git commits: only if `.git` exists; this workspace may have no git — skip commit steps when absent.
- Do not apply old half-migrations; rewrite `004` only (prod never applied it). Local DBs that already ran old `004` must be reset before `db push`.

## File Structure

| Path | Responsibility |
|------|----------------|
| `supabase/migrations/004_commitment_workflow.sql` | Full schema, RLS, RPCs, storage bucket limits, pending evidence, vision consent |
| `src/lib/commitments.ts` | Schedule math, revision windows, month clamp, name sanitization helpers |
| `src/lib/commitments.test.ts` | Unit tests for schedule/revision/sanitize/clamp |
| `src/lib/images.ts` | Shared magic-byte + size validation (used by upload + extract) |
| `src/lib/images.test.ts` | Magic-byte tests |
| `src/contracts/commitment.ts` | Zod schemas for new fields / payment actual_amount / client_request_id |
| `src/contracts/agents.ts` | Extract request consent fields |
| `src/config/env.ts`, `.env.example` | `SUPABASE_SERVICE_ROLE_KEY` |
| `src/lib/supabase/server.ts` | `createServiceSupabase()` |
| `src/lib/supabase/commitments.ts` | RPC wrappers; drop multi-step writes |
| `src/config/compliance.ts` (or new `src/config/vision-consent.ts`) | Policy version + consent text EN/BM |
| `app/api/commitments/route.ts` | GET/POST via RPC |
| `app/api/commitments/[id]/route.ts` | PATCH/DELETE via RPC |
| `app/api/commitments/[id]/payments/route.ts` | mark/undo via RPC |
| `app/api/extract/route.ts` | Consent + magic bytes |
| `app/api/evidence/upload/route.ts` | Service-role upload + pending row |
| `src/components/commitments/CommitmentForm.tsx` | Consent payload, manual clear, AI UX |
| `src/components/commitments/CommitmentsClient.tsx` | Actual amount, Radix tabs, a11y, month clamp |
| `src/components/commitments/commitments.module.css` | 44px targets, AI field highlight |
| `src/i18n/index.ts` | Commitments + vision consent strings |
| `src/agents/vision-extraction.ts` | Sanitize extracted names |

---

### Task 1: Pure schedule helpers + tests (items 3, 12, 13 helpers)

**Files:**
- Modify: `src/lib/commitments.ts`
- Create: `src/lib/commitments.test.ts`
- Create: `src/lib/images.ts`
- Create: `src/lib/images.test.ts`

**Interfaces:**
- Produces: `generateOccurrenceDates(..., { fromDate?, maxOccurrences? })` throws `Error('Occurrence materialization limit exceeded')` when cap hit with more dates remaining
- Produces: `clampMonth(month: string): string`
- Produces: `sanitizeExtractedCommitmentName(name: string): string`
- Produces: `hasValidImageSignature(buffer: Buffer, type: string): boolean`
- Produces: `assertImageBuffer(buffer: Buffer, mimeType: string, maxBytes: number): void`

- [ ] **Step 1: Write failing tests**

Create `src/lib/commitments.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  clampMonth,
  generateOccurrenceDates,
  sanitizeExtractedCommitmentName,
  shiftMonth,
} from "./commitments";

describe("generateOccurrenceDates", () => {
  it("throws when materialization would exceed the cap", () => {
    expect(() =>
      generateOccurrenceDates(
        {
          due_date: "2020-01-01",
          recurring: true,
          frequency: "weekly",
          archived_at: null,
        },
        "2100-12-31",
        { maxOccurrences: 10 },
      ),
    ).toThrow(/materialization limit/i);
  });

  it("generates from fromDate without rewriting earlier anchors", () => {
    const dates = generateOccurrenceDates(
      {
        due_date: "2026-01-15",
        recurring: true,
        frequency: "monthly",
        archived_at: null,
      },
      "2026-04-30",
      { fromDate: "2026-03-01" },
    );
    expect(dates[0]).toBe("2026-03-15");
    expect(dates).not.toContain("2026-01-15");
  });
});

describe("clampMonth", () => {
  it("clamps below and above range", () => {
    expect(clampMonth("1999-12")).toBe("2000-01");
    expect(clampMonth("2101-01")).toBe("2100-12");
    expect(clampMonth("2026-07")).toBe("2026-07");
  });
});

describe("sanitizeExtractedCommitmentName", () => {
  it("strips long digit runs", () => {
    expect(sanitizeExtractedCommitmentName("Maybank 123456789012")).toBe("Maybank");
  });
});

describe("shiftMonth with clamp", () => {
  it("does not leave the allowed window when used with clampMonth", () => {
    expect(clampMonth(shiftMonth("2000-01", -1))).toBe("2000-01");
    expect(clampMonth(shiftMonth("2100-12", 1))).toBe("2100-12");
  });
});
```

Create `src/lib/images.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { assertImageBuffer, hasValidImageSignature } from "./images";

describe("hasValidImageSignature", () => {
  it("accepts PNG magic bytes", () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
    expect(hasValidImageSignature(png, "image/png")).toBe(true);
  });

  it("rejects non-images", () => {
    expect(hasValidImageSignature(Buffer.from("hello"), "image/png")).toBe(false);
  });
});

describe("assertImageBuffer", () => {
  it("rejects oversized buffers", () => {
    const png = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.alloc(100),
    ]);
    expect(() => assertImageBuffer(png, "image/png", 50)).toThrow(/10 MB|smaller|size/i);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/commitments.test.ts src/lib/images.test.ts`  
Expected: FAIL (missing exports / wrong signatures)

- [ ] **Step 3: Implement helpers**

In `src/lib/commitments.ts`, replace `generateOccurrenceDates` signature and body so the third argument is either a string `fromDate` (backward compatible) or an options object:

```ts
type GenerateOccurrenceOptions = {
  fromDate?: string;
  maxOccurrences?: number;
};

export function generateOccurrenceDates(
  commitment: Pick<Commitment, "due_date" | "recurring" | "frequency" | "archived_at">,
  throughDate: string,
  fromDateOrOptions: string | GenerateOccurrenceOptions = commitment.due_date,
): string[] {
  const options: GenerateOccurrenceOptions =
    typeof fromDateOrOptions === "string"
      ? { fromDate: fromDateOrOptions }
      : fromDateOrOptions;
  const fromDate = options.fromDate ?? commitment.due_date;
  const maximumOccurrences = options.maxOccurrences ?? 5_000;

  if (throughDate < commitment.due_date) return [];
  const frequency = normaliseFrequency(commitment);
  const anchor = parseDate(commitment.due_date);
  const archivedOn = commitment.archived_at?.slice(0, 10) ?? null;
  const dates: string[] = [];

  for (let index = 0; index <= maximumOccurrences; index += 1) {
    const value = isoDate(frequency === "none" ? anchor : occurrenceAt(anchor, frequency, index));
    if (value > throughDate || (archivedOn && value >= archivedOn)) break;
    if (index === maximumOccurrences) {
      throw new Error("Occurrence materialization limit exceeded");
    }
    if (value >= fromDate) dates.push(value);
    if (frequency === "none") break;
  }

  return dates;
}

export function clampMonth(month: string): string {
  if (month < "2000-01") return "2000-01";
  if (month > "2100-12") return "2100-12";
  return month;
}

export function sanitizeExtractedCommitmentName(name: string): string {
  return name
    .replace(/\d{8,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}
```

Create `src/lib/images.ts` by moving the signature helpers from `app/api/evidence/upload/route.ts`:

```ts
export function hasValidImageSignature(buffer: Buffer, type: string): boolean {
  if (type === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (type === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (type === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }
  return false;
}

export function assertImageBuffer(buffer: Buffer, mimeType: string, maxBytes: number): void {
  if (buffer.length === 0) throw new Error("The selected image is empty");
  if (buffer.length > maxBytes) throw new Error("Image must be 10 MB or smaller");
  if (!hasValidImageSignature(buffer, mimeType)) {
    throw new Error("The selected file is not a valid image");
  }
}
```

Update `app/api/evidence/upload/route.ts` to import `hasValidImageSignature` / `assertImageBuffer` from `@/lib/images` (delete local duplicate).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/lib/commitments.test.ts src/lib/images.test.ts`  
Expected: PASS

- [ ] **Step 5: Commit (if git exists)**

```bash
git add src/lib/commitments.ts src/lib/commitments.test.ts src/lib/images.ts src/lib/images.test.ts app/api/evidence/upload/route.ts
git commit -m "$(cat <<'EOF'
test: add schedule materialization and image validation helpers

EOF
)"
```

---

### Task 2: Rewrite migration 004 (items 1, 2, 3, 5–10, 12)

**Files:**
- Modify: `supabase/migrations/004_commitment_workflow.sql` (full replace)
- Modify: `.env.example` (document service role; used in Task 3)

**Interfaces:**
- Produces SQL RPCs callable as:
  - `create_commitment(p jsonb) → jsonb`
  - `update_commitment_schedule(p jsonb) → jsonb`
  - `archive_commitment(p_commitment_id uuid) → jsonb`
  - `mark_occurrence_paid(p_commitment_id uuid, p_due_date date, p_actual_amount numeric) → jsonb`
  - `undo_occurrence_payment(p_commitment_id uuid, p_due_date date) → jsonb`
  - `ensure_occurrences_through(p_commitment_id uuid, p_through date) → void`
  - `cleanup_pending_evidence() → int` (deletes pending > 24h)
- Produces tables: `vision_consent_logs`, `pending_evidence`
- Produces: SELECT-only RLS on commitments/occurrences for `authenticated`

- [ ] **Step 1: Replace `004_commitment_workflow.sql` entirely**

Write the migration to perform, in order:

1. Add commitment columns if missing: `amount_is_estimate`, `notes`, `archived_at`, `updated_at`, `schedule_effective_on`, `materialized_through`, `client_request_id`.
2. Legacy normalize categories/frequencies as in the spec; quarantine bad amounts/dates with `archived_at` + notes prefix `[migrated-invalid]`.
3. Set `recurring = (frequency <> 'none')`; default frequency `none` NOT NULL.
4. Add/validate constraints (relation-qualified `pg_constraint` checks on `conrelid = 'public.commitments'::regclass`):
   - `amount > 0`
   - frequency enum
   - category enum (canonical set only after mapping — drop legacy labels from CHECK after map)
   - `char_length(name) BETWEEN 1 AND 120`
   - `notes IS NULL OR char_length(notes) <= 500`
   - `recurring = (frequency <> 'none')`
5. `UNIQUE (commitment_id, user_id)`; `UNIQUE (user_id, client_request_id)` where `client_request_id IS NOT NULL`.
6. Create `commitment_occurrences` with:
   - `scheduled_amount`, `actual_amount`, `amount`, `paid_at`, `amount_is_estimate`
   - `UNIQUE (commitment_id, due_date)`
   - `FOREIGN KEY (commitment_id, user_id) REFERENCES commitments(commitment_id, user_id) ON DELETE CASCADE`
7. Backfill first occurrence from each commitment (`scheduled_amount = amount`, `actual_amount` null unless status paid then set both).
8. RLS: drop `FOR ALL` policies; create `SELECT` only for owner on both tables. Revoke `INSERT/UPDATE/DELETE` from `authenticated` on both tables; grant `EXECUTE` on RPCs to `authenticated`.
9. Create `vision_consent_logs` (`user_id` → `profiles(id)`, `evidence_path`, `purpose`, `policy_version`, `consent_text`, `consented_at`) with owner SELECT + no client INSERT (API uses service role or RPC `record_vision_consent`).
10. Create `pending_evidence` (`evidence_path PK`, `user_id`, `status` check in (`pending`,`attached`), `created_at`).
11. Storage bucket update:

```sql
UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp']
WHERE id = 'evidence';

DROP POLICY IF EXISTS "owner uploads evidence" ON storage.objects;
DROP POLICY IF EXISTS "owner deletes evidence" ON storage.objects;
-- keep owner reads for signed URL path if still needed; prefer service role for all writes
```

12. Implement PL/pgSQL helpers inside the migration:
    - Malaysia “today” via `(timezone('Asia/Kuala_Lumpur', now()))::date`
    - Occurrence generation loop matching TS frequencies (`none|weekly|fortnightly|monthly|quarterly|yearly`) with month-end clamping
    - Cap: raise exception if more than 5000 rows would be inserted in one ensure call
    - `create_commitment`: idempotent on `(user_id, client_request_id)`; insert + ensure through max(month end, due_date); set `materialized_through`
    - `update_commitment_schedule`: lock row `FOR UPDATE`; if `expected_updated_at` provided and mismatches → raise `'stale_commitment'`; `schedule_effective_on` default greatest(today, …); reject if any paid occurrence with `due_date >= effective`; delete unpaid `due_date >= effective`; update parent; regenerate from effective using new schedule fields; bump `updated_at`
    - `archive_commitment`: if already archived return row; else set `archived_at` to now(), delete unpaid future (`due_date >= today`)
    - `mark_occurrence_paid` / `undo_occurrence_payment`: idempotent desired-state returns; estimates require `p_actual_amount`
    - `ensure_occurrences_through`: only dates `> coalesce(materialized_through, due_date - 1)` up to `p_through`
    - `cleanup_pending_evidence`: delete storage paths via note that Storage deletion from SQL may need edge function — **for this migration**, delete `pending_evidence` rows older than 24h that are still `pending` and not referenced; document that object cleanup is performed by Next.js cron route `POST /api/evidence/cleanup` (Task 6) calling service-role `storage.remove`

Include `GRANT EXECUTE ON FUNCTION ... TO authenticated` for each user-facing RPC.

- [ ] **Step 2: Sanity-check SQL locally (if Supabase CLI available)**

Run: `npx supabase db lint` or apply to a throwaway DB.  
If local already applied old 004: reset DB first (`supabase db reset` in dev only).  
Expected: migration applies without error on empty/legacy-001/002/003 state.

- [ ] **Step 3: Commit (if git exists)**

```bash
git add supabase/migrations/004_commitment_workflow.sql
git commit -m "$(cat <<'EOF'
feat(db): harden commitments schema with ownership RPCs

EOF
)"
```

---

### Task 3: Env, service role client, contracts (items 4, 5, 8, 9)

**Files:**
- Modify: `src/config/env.ts`
- Modify: `.env.example`
- Modify: `src/lib/supabase/server.ts`
- Modify: `src/contracts/commitment.ts`
- Modify: `src/contracts/agents.ts`
- Create: `src/config/vision-consent.ts`

**Interfaces:**
- Produces: `createServiceSupabase(): SupabaseClient`
- Produces: `VISION_CONSENT_POLICY_VERSION = 'vision-extract-v1'`
- Produces: `visionConsentText(lang: 'BM'|'EN'): string` mentioning Google Gemini
- Produces updated Zod types with `scheduled_amount`, `actual_amount`, `client_request_id`, `expected_updated_at`, `schedule_effective_on`

- [ ] **Step 1: Write failing contract/parse tests**

Add to `src/lib/commitments.test.ts` or create `src/contracts/commitment.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createCommitmentSchema, recordCommitmentPaymentSchema, commitmentOccurrenceSchema } from "@/contracts";
import { extractRequestSchema } from "@/contracts/agents";

describe("commitment contracts", () => {
  it("accepts client_request_id on create", () => {
    const parsed = createCommitmentSchema.parse({
      name: "Rent",
      amount: 100,
      due_date: "2026-08-01",
      frequency: "monthly",
      client_request_id: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsed.client_request_id).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("requires actual_amount field shape on payment schema", () => {
    expect(
      recordCommitmentPaymentSchema.parse({ due_date: "2026-08-01", actual_amount: 120 }).actual_amount,
    ).toBe(120);
  });

  it("parses occurrence with scheduled and actual amounts", () => {
    const row = commitmentOccurrenceSchema.parse({
      occurrence_id: "o1",
      commitment_id: "c1",
      user_id: "u1",
      due_date: "2026-08-01",
      amount: 120,
      scheduled_amount: 100,
      actual_amount: 120,
      amount_is_estimate: false,
      paid_at: "2026-08-02T00:00:00.000Z",
    });
    expect(row.scheduled_amount).toBe(100);
  });
});

describe("extractRequestSchema", () => {
  it("requires consent fields", () => {
    expect(() =>
      extractRequestSchema.parse({ kind: "commitment", evidence_path: "u/a.png" }),
    ).toThrow();
    expect(
      extractRequestSchema.parse({
        kind: "commitment",
        evidence_path: "u/a.png",
        consent_confirmed: true,
        consent_policy_version: "vision-extract-v1",
      }).consent_policy_version,
    ).toBe("vision-extract-v1");
  });
});
```

- [ ] **Step 2: Run to verify fail**

Run: `npm test -- src/contracts/commitment.test.ts` (or wherever placed)  
Expected: FAIL

- [ ] **Step 3: Implement contracts + env + service client**

`.env.example` add:

```
# Server-only — Storage writes and consent inserts (never expose to client)
SUPABASE_SERVICE_ROLE_KEY=
```

`src/config/env.ts`: add optional `SUPABASE_SERVICE_ROLE_KEY`; expose on `AppEnv`.

`src/lib/supabase/server.ts`:

```ts
export function createServiceSupabase(): SupabaseClient {
  const { NEXT_PUBLIC_SUPABASE_URL: url } = appConfig.env;
  const key = appConfig.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service role is not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
```

`src/config/vision-consent.ts`:

```ts
export const VISION_CONSENT_POLICY_VERSION = "vision-extract-v1" as const;

export function visionConsentText(lang: "BM" | "EN"): string {
  if (lang === "BM") {
    return "Saya bersetuju imej bukti ini dihantar ke Google Gemini untuk pengekstrakan medan borang. Persetujuan ini terikat kepada imej yang dimuat naik.";
  }
  return "I consent to this proof image being sent to Google Gemini for form-field extraction. This consent applies only to the uploaded image.";
}
```

Update `createCommitmentSchema` with optional `client_request_id: z.string().uuid().optional()`.  
Update `updateCommitmentSchema` with optional `schedule_effective_on`, `expected_updated_at`.  
Update `commitmentOccurrenceSchema`:

```ts
scheduled_amount: z.coerce.number().positive(),
actual_amount: z.coerce.number().positive().nullable().default(null),
amount: z.coerce.number().positive(), // display
```

Update `recordCommitmentPaymentSchema`:

```ts
export const recordCommitmentPaymentSchema = z.object({
  due_date: commitmentDateSchema,
  actual_amount: z.number().positive().max(10_000_000).optional(),
});
```

Update `extractRequestSchema`:

```ts
export const extractRequestSchema = z.object({
  kind: z.enum(["income", "commitment"]),
  evidence_path: z.string().min(1),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("vision-extract-v1"),
});
```

Also extend `commitmentSchema` with `updated_at`, `schedule_effective_on`, `materialized_through`, `client_request_id` nullable/optional as needed for SELECT parsing.

- [ ] **Step 4: Run tests**

Run: `npm test`  
Expected: PASS (including new contract tests)

- [ ] **Step 5: Commit (if git exists)**

```bash
git add src/config/env.ts src/config/vision-consent.ts src/lib/supabase/server.ts src/contracts/commitment.ts src/contracts/agents.ts .env.example src/contracts/commitment.test.ts
git commit -m "$(cat <<'EOF'
feat: add service role client and hardened commitment contracts

EOF
)"
```

---

### Task 4: Supabase RPC wrappers + API routes (items 2, 3, 7, 8, 9, 12)

**Files:**
- Modify: `src/lib/supabase/commitments.ts`
- Modify: `app/api/commitments/route.ts`
- Modify: `app/api/commitments/[id]/route.ts`
- Modify: `app/api/commitments/[id]/payments/route.ts`

**Interfaces:**
- Consumes: RPCs from Task 2; contracts from Task 3
- Produces: HTTP behavior matching spec (idempotent archive/pay; overdue pagination)

- [ ] **Step 1: Rewrite `src/lib/supabase/commitments.ts` RPC helpers**

Replace multi-step `ensureCommitmentOccurrences` upserts used for mutations with:

```ts
export async function rpcCreateCommitment(supabase: SupabaseClient, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc("create_commitment", { p: payload });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcUpdateCommitmentSchedule(supabase: SupabaseClient, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc("update_commitment_schedule", { p: payload });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcArchiveCommitment(supabase: SupabaseClient, commitmentId: string) {
  const { data, error } = await supabase.rpc("archive_commitment", { p_commitment_id: commitmentId });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcMarkPaid(
  supabase: SupabaseClient,
  commitmentId: string,
  dueDate: string,
  actualAmount?: number,
) {
  const { data, error } = await supabase.rpc("mark_occurrence_paid", {
    p_commitment_id: commitmentId,
    p_due_date: dueDate,
    p_actual_amount: actualAmount ?? null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcUndoPaid(supabase: SupabaseClient, commitmentId: string, dueDate: string) {
  const { data, error } = await supabase.rpc("undo_occurrence_payment", {
    p_commitment_id: commitmentId,
    p_due_date: dueDate,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function rpcEnsureThrough(supabase: SupabaseClient, commitmentId: string, throughDate: string) {
  const { error } = await supabase.rpc("ensure_occurrences_through", {
    p_commitment_id: commitmentId,
    p_through: throughDate,
  });
  if (error) throw new Error(error.message);
}
```

Keep `assertOwnedEvidencePath` but implement listing via service role when anon cannot list after policy change, **or** check `pending_evidence` / storage with service client after `requireUser`.

Keep `removeEvidenceIfUnreferenced` using `createServiceSupabase()` for `storage.remove`.

- [ ] **Step 2: Wire GET/POST `app/api/commitments/route.ts`**

- GET: parse month through `clampMonth`; SELECT commitments; for each active commitment call `rpcEnsureThrough` for `bounds.endInclusive` (or one RPC batch if added); load month occurrences; load overdue with `.limit(100)` and optional `?overdue_cursor=YYYY-MM-DD` using `.gt('due_date', cursor)` or `.gte` + skip — return `overdue_next_cursor` when full page.
- POST: parse `createCommitmentSchema` (with `client_request_id`); `assertOwnedEvidencePath`; `rpcCreateCommitment`; mark pending evidence attached via service client update `pending_evidence.status = 'attached'`.

Map RPC errors containing `stale_commitment` / `paid_occurrences_block_revision` / `materialization limit` to 409/400 appropriately.

- [ ] **Step 3: Wire PATCH/DELETE `[id]/route.ts`**

- PATCH: call `rpcUpdateCommitmentSchedule` with patch + `expected_updated_at` + `schedule_effective_on` (default today MY).
- DELETE: `rpcArchiveCommitment`; treat already-archived as 200 with row.

- [ ] **Step 4: Wire payments route**

- POST: if commitment `amount_is_estimate` (or occurrence `amount_is_estimate`) and `actual_amount` missing → 400 `"Enter the actual amount paid"`.
- Call `rpcMarkPaid` / `rpcUndoPaid`. Map “already paid” to 200 current row.

- [ ] **Step 5: Run unit tests + typecheck**

Run: `npx tsc --noEmit && npm test`  
Expected: PASS

- [ ] **Step 6: Commit (if git exists)**

```bash
git add src/lib/supabase/commitments.ts app/api/commitments
git commit -m "$(cat <<'EOF'
feat(api): route commitment mutations through RPCs

EOF
)"
```

---

### Task 5: Extract consent + storage validation (items 4, 5)

**Files:**
- Modify: `app/api/extract/route.ts`
- Modify: `app/api/evidence/upload/route.ts`
- Modify: `src/agents/vision-extraction.ts` (sanitize names)
- Test: extend `src/agents/vision-extraction.test.ts`

**Interfaces:**
- Consumes: `extractRequestSchema`, `VISION_CONSENT_POLICY_VERSION`, `assertImageBuffer`, `createServiceSupabase`
- Produces: 403/400 without consent; 415 on bad magic; consent row before Gemini

- [ ] **Step 1: Failing test for name sanitization in vision agent**

In `src/agents/vision-extraction.test.ts` add expectation that commitment extraction pipeline strips long digit runs from names (call the exported sanitizer or the mapping function).

- [ ] **Step 2: Implement extract route**

```ts
// After requireUser + parse:
if (input.consent_policy_version !== VISION_CONSENT_POLICY_VERSION || input.consent_confirmed !== true) {
  return jsonError("AI analysis consent is required", 403);
}
if (!input.evidence_path.startsWith(`${user.id}/`)) {
  return jsonError("Evidence does not belong to current user", 403);
}

const service = createServiceSupabase();
// download via service
const { data: image, error } = await service.storage.from(appConfig.storage.bucket).download(input.evidence_path);
if (error || !image) return jsonError("Evidence image was not found", 404);

const buffer = Buffer.from(await image.arrayBuffer());
try {
  assertImageBuffer(buffer, imageMimeType(input.evidence_path, image.type), appConfig.storage.maxUploadBytes);
} catch (e) {
  return jsonError(e instanceof Error ? e.message : "Invalid image", 415);
}

const profileLang = /* fetch profiles.language or default EN */;
await service.from("vision_consent_logs").insert({
  user_id: user.id,
  evidence_path: input.evidence_path,
  purpose: input.kind === "income" ? "vision_extraction_income" : "vision_extraction_commitment",
  policy_version: VISION_CONSENT_POLICY_VERSION,
  consent_text: visionConsentText(profileLang === "BM" ? "BM" : "EN"),
});

// then Gemini; on model failure return manualExtraction; do NOT swallow 415 cases above
```

- [ ] **Step 3: Implement upload with service role + pending_evidence**

After `requireUser` validation of file:

```ts
const service = createServiceSupabase();
const { error } = await service.storage.from(appConfig.storage.bucket).upload(evidencePath, buffer, {
  contentType: file.type,
  upsert: false,
});
await service.from("pending_evidence").insert({
  evidence_path: evidencePath,
  user_id: user.id,
  status: "pending",
});
// signed URL via service
```

DELETE: service-role remove only if pending or unreferenced; do not clear client path before success response.

- [ ] **Step 4: Sanitize in `extractCommitmentFromImage` mapping** using `sanitizeExtractedCommitmentName`.

- [ ] **Step 5: Run tests**

Run: `npm test && npx tsc --noEmit`  
Expected: PASS

- [ ] **Step 6: Commit (if git exists)**

```bash
git add app/api/extract/route.ts app/api/evidence/upload/route.ts src/agents/vision-extraction.ts src/agents/vision-extraction.test.ts
git commit -m "$(cat <<'EOF'
feat: enforce vision consent and server-side image checks

EOF
)"
```

---

### Task 6: Evidence lifecycle + cleanup route (items 10, 11 API half)

**Files:**
- Create: `app/api/evidence/cleanup/route.ts`
- Modify: `src/lib/supabase/commitments.ts` (attach helper)
- Modify: commitment create/update paths to set `pending_evidence.status = 'attached'`

**Interfaces:**
- Produces: `POST /api/evidence/cleanup` — service-protected (require `CRON_SECRET` header or authenticated admin); lists pending > 24h, removes storage objects, deletes rows
- Produces: `attachPendingEvidence(service, userId, path)` 

- [ ] **Step 1: Implement attach + cleanup**

```ts
// cleanup route
export async function POST(req: Request) {
  const secret = req.headers.get("x-cron-secret");
  if (!secret || secret !== process.env.CRON_SECRET) return jsonError("Unauthorized", 401);
  const service = createServiceSupabase();
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: rows } = await service
    .from("pending_evidence")
    .select("evidence_path,user_id")
    .eq("status", "pending")
    .lt("created_at", cutoff);
  // for each: confirm not referenced by commitments/income_records; storage.remove; delete row
  return jsonOk({ removed: rows?.length ?? 0 });
}
```

Document `CRON_SECRET` in `.env.example`.

- [ ] **Step 2: Manual verification notes** (no automated cron in CI): unit-test the cutoff filter with a pure helper if extracted.

- [ ] **Step 3: Commit (if git exists)**

```bash
git add app/api/evidence/cleanup/route.ts src/lib/supabase/commitments.ts .env.example
git commit -m "$(cat <<'EOF'
feat: add pending evidence attach and cleanup job

EOF
)"
```

---

### Task 7: CommitmentForm — consent, manual clear, AI UX (items 4, 11, 13)

**Files:**
- Modify: `src/components/commitments/CommitmentForm.tsx`
- Modify: `src/components/commitments/commitments.module.css`
- Modify: `src/i18n/index.ts`

**Interfaces:**
- Consumes: `VISION_CONSENT_POLICY_VERSION`, dictionary keys
- Produces: extract body includes consent fields; manual mode never uploads; AI highlights + warnings + preview

- [ ] **Step 1: Update extract call payload**

When calling `/api/extract`, send:

```ts
{
  kind: "commitment",
  evidence_path,
  consent_confirmed: true as const,
  consent_policy_version: "vision-extract-v1",
}
```

Only allow extract when checkbox checked; checkbox label from i18n (`visionConsent` EN/BM) matching server text.

- [ ] **Step 2: Manual mode switch**

On selecting “Enter manually”:

```ts
setFile(null);
if (previewUrl) URL.revokeObjectURL(previewUrl);
setPreviewUrl(null);
if (pendingEvidencePath) {
  await fetch("/api/evidence/upload", {
    method: "DELETE",
    body: JSON.stringify({ evidence_path: pendingEvidencePath }),
  });
  // only clear local path after 2xx
  setPendingEvidencePath(null);
}
setEntryMode("manual");
```

On save in manual mode: skip upload entirely (`proof_image_path: null` unless editing existing attached proof intentionally kept — for new forms null).

- [ ] **Step 3: AI UX**

- Track which fields were filled from extraction.
- Apply CSS class `aiSuggested` on those inputs.
- If `confidence < 0.7`, show banner “Needs careful review” / BM equivalent.
- Render `warnings` list and image preview.
- Generate `client_request_id` with `crypto.randomUUID()` once per form mount for create POST.

- [ ] **Step 4: Field errors + focus**

On Zod/API validation failure, set per-field errors and `document.getElementById(field)?.focus()`.

- [ ] **Step 5: Run lint on component + tests**

Run: `npm run lint && npm test`  
Expected: PASS

- [ ] **Step 6: Commit (if git exists)**

```bash
git add src/components/commitments/CommitmentForm.tsx src/components/commitments/commitments.module.css src/i18n/index.ts
git commit -m "$(cat <<'EOF'
feat(ui): harden commitment form consent, proof clear, and AI review

EOF
)"
```

---

### Task 8: CommitmentsClient — payments, a11y, i18n, month clamp (items 8, 14)

**Files:**
- Modify: `src/components/commitments/CommitmentsClient.tsx`
- Modify: `src/components/commitments/commitments.module.css`
- Modify: `src/i18n/index.ts`

**Interfaces:**
- Consumes: `clampMonth`, `Tabs` from `@/components/ui/tabs`, payment `actual_amount`
- Produces: accessible tabs; 44px controls; BM/EN copy for commitments chrome

- [ ] **Step 1: Replace fake tabs with Radix `Tabs`**

Use `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` from `@/components/ui/tabs`. Keep visual styling via `commitments.module.css` classNames on the primitives. Each trigger must control a `TabsContent` panel.

- [ ] **Step 2: Actual amount on mark paid**

When occurrence `amount_is_estimate` and unpaid, open a small prompt/dialog asking for actual amount (default `scheduled_amount` or `amount`), then POST `{ due_date, actual_amount }`.

- [ ] **Step 3: Month navigation**

```ts
setMonth((current) => clampMonth(shiftMonth(current, delta)));
```

- [ ] **Step 4: CSS touch targets**

Raise `.viewTabs button` and primary icon buttons from 32px to `min-height/min-width: 44px` (and padding) in `commitments.module.css`.

- [ ] **Step 5: Wire dictionary**

Load profile language (existing pattern in app) and use `getDict` keys for commitments titles, empty states, consent already in form, mark-paid labels.

- [ ] **Step 6: Verify**

Run: `npm run lint && npx tsc --noEmit && npm test && npm run build`  
Expected: all PASS

- [ ] **Step 7: Commit (if git exists)**

```bash
git add src/components/commitments/CommitmentsClient.tsx src/components/commitments/commitments.module.css src/i18n/index.ts
git commit -m "$(cat <<'EOF'
feat(ui): improve commitments a11y, payments actual amount, and i18n

EOF
)"
```

---

### Task 9: Final verification gate (all items)

**Files:** none new — verify checklist

- [ ] **Step 1: Spec coverage walk**

Confirm each of items 1–14 has landed (use checklist in the design spec). Manually verify:
- Composite FK exists in `004`
- Routes call RPCs only for mutations
- Extract rejects without consent
- Upload uses service role
- Manual mode clears file
- Build green

- [ ] **Step 2: Run full gate**

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Expected: all succeed.

- [ ] **Step 3: Local DB note**

If developers already applied old `004`, document in PR/summary: run `supabase db reset` (dev) before push. Do not deploy until migration applied cleanly once.

---

## Spec coverage self-review

| Spec item | Task(s) |
|-----------|---------|
| 1 Ownership FK/RLS | Task 2 |
| 2 Atomic ops | Task 2, 4 |
| 3 Schedule effective on | Task 2, 4 |
| 4 AI consent server | Task 3, 5, 7 |
| 5 Storage/extract limits | Task 2, 5 |
| 6 Legacy normalization | Task 2 |
| 7 Read-only + RPC | Task 2, 4 |
| 8 Actual amounts | Task 2, 3, 4, 8 |
| 9 Idempotency | Task 2, 4, 7 (`client_request_id`) |
| 10 Evidence lifecycle | Task 2, 6 |
| 11 Manual clear file | Task 7 |
| 12 Materialization bounds | Task 1, 2, 4 |
| 13 AI confidence UX | Task 1, 5, 7 |
| 14 A11y + BM | Task 7, 8 |

## Placeholder / consistency notes

- RPC parameter names are locked as `p`, `p_commitment_id`, `p_due_date`, `p_actual_amount`, `p_through` — API wrappers must match.
- Consent version literal is `vision-extract-v1` in contracts, config, and UI.
- Service role required for Storage writes after dropping authenticated INSERT/DELETE policies.
