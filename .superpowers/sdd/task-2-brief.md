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


## Additional binding notes

- Skip git commits.
- Spec details: docs/superpowers/specs/2026-07-16-commitments-hardening-design.md (Schema + RPCs sections).
- Existing migrations to remain compatible: 001_init.sql, 002_profiles_income.sql, 003_monthly_income_security_invoker.sql.
- Current thin 004 is at supabase/migrations/004_commitment_workflow.sql — replace entirely.
- RPC auth: every function SECURITY DEFINER, SET search_path = public, assert auth.uid().
- Malaysia today: (timezone('Asia/Kuala_Lumpur', now()))::date
- Occurrence cap: raise on >5000 in one ensure call.
- Report to: /Users/yuxuanchia/Documents/meme/.superpowers/sdd/task-2-report.md

