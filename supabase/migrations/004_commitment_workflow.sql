-- Commitments workflow hardening: ownership, RPCs, schedule revisions, evidence/consent.
-- Apply on top of 001–003. If an older thin 004 was already applied locally, reset the DB first.

-- ---------------------------------------------------------------------------
-- 1. Commitment columns
-- ---------------------------------------------------------------------------
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS amount_is_estimate BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS schedule_effective_on DATE;
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS materialized_through DATE;
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS client_request_id UUID;

UPDATE commitments
SET schedule_effective_on = due_date
WHERE schedule_effective_on IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Legacy normalization + quarantine
-- ---------------------------------------------------------------------------
UPDATE commitments
SET category = CASE category
  WHEN 'rent' THEN 'housing'
  WHEN 'utility' THEN 'utilities_connectivity'
  WHEN 'loan' THEN 'loan_financing'
  WHEN 'insurance' THEN 'insurance_takaful'
  WHEN 'instalment' THEN 'credit_bnpl'
  ELSE category
END;

UPDATE commitments
SET
  frequency = CASE
    WHEN recurring = false THEN 'none'
    WHEN frequency IS NULL OR frequency NOT IN ('none', 'weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly')
      THEN 'monthly'
    ELSE frequency
  END,
  recurring = CASE
    WHEN recurring = false THEN false
    WHEN frequency IS NULL OR frequency = 'none' THEN false
    ELSE true
  END;

-- Quarantine rows that cannot satisfy hard constraints, and normalize fields
-- so VALIDATE CONSTRAINT can succeed after cleanup.
UPDATE commitments
SET
  archived_at = COALESCE(archived_at, now()),
  amount = CASE WHEN amount IS NULL OR amount <= 0 THEN 0.01 ELSE amount END,
  due_date = CASE
    WHEN due_date IS NULL OR due_date < DATE '2000-01-01' THEN DATE '2000-01-01'
    WHEN due_date > DATE '2100-12-31' THEN DATE '2100-12-31'
    ELSE due_date
  END,
  name = CASE
    WHEN name IS NULL OR btrim(name) = '' THEN 'Invalid commitment'
    WHEN char_length(name) > 120 THEN left(name, 120)
    ELSE name
  END,
  category = CASE
    WHEN category IN (
      'housing', 'vehicle_transport', 'loan_financing', 'credit_bnpl',
      'utilities_connectivity', 'insurance_takaful', 'education',
      'family_support', 'business_work', 'tax_statutory',
      'savings_contributions', 'other'
    ) THEN category
    ELSE 'other'
  END,
  notes = CASE
    WHEN notes IS NULL OR notes = '' THEN '[migrated-invalid] quarantined during 004'
    WHEN notes LIKE '[migrated-invalid]%' THEN notes
    ELSE left('[migrated-invalid] ' || notes, 500)
  END
WHERE amount IS NULL
   OR amount <= 0
   OR due_date IS NULL
   OR due_date < DATE '2000-01-01'
   OR due_date > DATE '2100-12-31'
   OR name IS NULL
   OR btrim(name) = ''
   OR char_length(name) > 120
   OR category NOT IN (
     'housing', 'vehicle_transport', 'loan_financing', 'credit_bnpl',
     'utilities_connectivity', 'insurance_takaful', 'education',
     'family_support', 'business_work', 'tax_statutory',
     'savings_contributions', 'other'
   );

UPDATE commitments
SET
  frequency = CASE WHEN recurring = false THEN 'none' ELSE COALESCE(NULLIF(frequency, 'none'), 'monthly') END,
  recurring = (COALESCE(frequency, 'none') <> 'none' AND recurring = true);

-- Reconcile recurring flag with frequency after normalization.
UPDATE commitments
SET recurring = (frequency <> 'none');

ALTER TABLE commitments ALTER COLUMN frequency SET DEFAULT 'none';
ALTER TABLE commitments ALTER COLUMN frequency SET NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Constraints (relation-qualified)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_amount_positive'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments
      ADD CONSTRAINT commitments_amount_positive CHECK (amount > 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_frequency_valid'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments
      ADD CONSTRAINT commitments_frequency_valid
      CHECK (frequency IN ('none', 'weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly')) NOT VALID;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_category_valid'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments DROP CONSTRAINT commitments_category_valid;
  END IF;

  ALTER TABLE commitments
    ADD CONSTRAINT commitments_category_valid
    CHECK (category IN (
      'housing', 'vehicle_transport', 'loan_financing', 'credit_bnpl',
      'utilities_connectivity', 'insurance_takaful', 'education',
      'family_support', 'business_work', 'tax_statutory',
      'savings_contributions', 'other'
    )) NOT VALID;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_name_length'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments
      ADD CONSTRAINT commitments_name_length
      CHECK (char_length(name) BETWEEN 1 AND 120) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_notes_length'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments
      ADD CONSTRAINT commitments_notes_length
      CHECK (notes IS NULL OR char_length(notes) <= 500) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_recurring_matches_frequency'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments
      ADD CONSTRAINT commitments_recurring_matches_frequency
      CHECK (recurring = (frequency <> 'none')) NOT VALID;
  END IF;
END $$;

ALTER TABLE commitments VALIDATE CONSTRAINT commitments_amount_positive;
ALTER TABLE commitments VALIDATE CONSTRAINT commitments_frequency_valid;
ALTER TABLE commitments VALIDATE CONSTRAINT commitments_category_valid;
ALTER TABLE commitments VALIDATE CONSTRAINT commitments_name_length;
ALTER TABLE commitments VALIDATE CONSTRAINT commitments_notes_length;
ALTER TABLE commitments VALIDATE CONSTRAINT commitments_recurring_matches_frequency;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitments_id_user_unique'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE commitments
      ADD CONSTRAINT commitments_id_user_unique UNIQUE (commitment_id, user_id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS commitments_user_client_request_id_uidx
  ON commitments (user_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. Occurrences table (composite ownership FK + amounts)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS commitment_occurrences (
  occurrence_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  due_date DATE NOT NULL,
  scheduled_amount NUMERIC(12,2) NOT NULL CHECK (scheduled_amount > 0),
  actual_amount NUMERIC(12,2) CHECK (actual_amount IS NULL OR actual_amount > 0),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  amount_is_estimate BOOLEAN NOT NULL DEFAULT false,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (commitment_id, due_date),
  FOREIGN KEY (commitment_id, user_id)
    REFERENCES commitments(commitment_id, user_id) ON DELETE CASCADE
);

-- Upgrade path if a thin occurrences table already exists without new columns.
ALTER TABLE commitment_occurrences ADD COLUMN IF NOT EXISTS scheduled_amount NUMERIC(12,2);
ALTER TABLE commitment_occurrences ADD COLUMN IF NOT EXISTS actual_amount NUMERIC(12,2);

UPDATE commitment_occurrences
SET scheduled_amount = COALESCE(scheduled_amount, amount)
WHERE scheduled_amount IS NULL;

UPDATE commitment_occurrences
SET amount = COALESCE(actual_amount, scheduled_amount, amount);

ALTER TABLE commitment_occurrences
  ALTER COLUMN scheduled_amount SET NOT NULL;

DO $$
BEGIN
  -- Replace single-column commitment FK with composite ownership FK when needed.
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitment_occurrences_commitment_id_fkey'
      AND conrelid = 'public.commitment_occurrences'::regclass
  ) THEN
    ALTER TABLE commitment_occurrences DROP CONSTRAINT commitment_occurrences_commitment_id_fkey;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'commitment_occurrences_commitment_user_fkey'
      AND conrelid = 'public.commitment_occurrences'::regclass
  ) THEN
    ALTER TABLE commitment_occurrences
      ADD CONSTRAINT commitment_occurrences_commitment_user_fkey
      FOREIGN KEY (commitment_id, user_id)
      REFERENCES commitments(commitment_id, user_id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS commitment_occurrences_user_due_idx
  ON commitment_occurrences (user_id, due_date);
CREATE INDEX IF NOT EXISTS commitment_occurrences_unpaid_idx
  ON commitment_occurrences (user_id, due_date)
  WHERE paid_at IS NULL;

-- Seed first known due payment from each commitment.
INSERT INTO commitment_occurrences (
  commitment_id, user_id, due_date, scheduled_amount, actual_amount, amount, amount_is_estimate, paid_at
)
SELECT
  c.commitment_id,
  c.user_id,
  c.due_date,
  c.amount,
  CASE WHEN c.status = 'paid' THEN c.amount ELSE NULL END,
  c.amount,
  c.amount_is_estimate,
  CASE WHEN c.status = 'paid' THEN COALESCE(c.created_at, now()) ELSE NULL END
FROM commitments c
ON CONFLICT (commitment_id, due_date) DO NOTHING;

UPDATE commitments c
SET materialized_through = COALESCE(
  materialized_through,
  (SELECT max(o.due_date) FROM commitment_occurrences o WHERE o.commitment_id = c.commitment_id)
);

-- ---------------------------------------------------------------------------
-- 5. RLS: SELECT-only for authenticated; mutations via RPCs
-- ---------------------------------------------------------------------------
ALTER TABLE commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE commitment_occurrences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own commit" ON commitments;
DROP POLICY IF EXISTS "own commitments select" ON commitments;
CREATE POLICY "own commitments select" ON commitments
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own commitment occurrences" ON commitment_occurrences;
DROP POLICY IF EXISTS "own commitment occurrences select" ON commitment_occurrences;
CREATE POLICY "own commitment occurrences select" ON commitment_occurrences
  FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON commitments FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON commitment_occurrences FROM authenticated;
GRANT SELECT ON commitments TO authenticated;
GRANT SELECT ON commitment_occurrences TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Vision consent + pending evidence
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vision_consent_logs (
  consent_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  evidence_path TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('vision_extraction_income', 'vision_extraction_commitment')),
  policy_version TEXT NOT NULL,
  consent_text TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vision_consent_logs_user_idx
  ON vision_consent_logs (user_id, consented_at DESC);

ALTER TABLE vision_consent_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own vision consent select" ON vision_consent_logs;
CREATE POLICY "own vision consent select" ON vision_consent_logs
  FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON vision_consent_logs FROM authenticated;
GRANT SELECT ON vision_consent_logs TO authenticated;

CREATE TABLE IF NOT EXISTS pending_evidence (
  evidence_path TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'attached')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pending_evidence_pending_created_idx
  ON pending_evidence (created_at)
  WHERE status = 'pending';

ALTER TABLE pending_evidence ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own pending evidence select" ON pending_evidence;
CREATE POLICY "own pending evidence select" ON pending_evidence
  FOR SELECT USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON pending_evidence FROM authenticated;
GRANT SELECT ON pending_evidence TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Storage bucket limits + drop direct client write/delete
-- ---------------------------------------------------------------------------
UPDATE storage.buckets
SET
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp']
WHERE id = 'evidence';

DROP POLICY IF EXISTS "owner uploads evidence" ON storage.objects;
DROP POLICY IF EXISTS "owner deletes evidence" ON storage.objects;

-- ---------------------------------------------------------------------------
-- 8. Helper: Malaysia calendar date + occurrence generation
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.malaysia_today()
RETURNS date
LANGUAGE sql
STABLE
AS $$
  SELECT (timezone('Asia/Kuala_Lumpur', now()))::date;
$$;

CREATE OR REPLACE FUNCTION public.commitment_occurrence_date(
  p_anchor date,
  p_frequency text,
  p_index integer
)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_months integer;
  v_year integer;
  v_month integer;
  v_day integer;
  v_last integer;
BEGIN
  IF p_frequency = 'none' THEN
    RETURN p_anchor;
  ELSIF p_frequency = 'weekly' THEN
    RETURN p_anchor + (p_index * 7);
  ELSIF p_frequency = 'fortnightly' THEN
    RETURN p_anchor + (p_index * 14);
  ELSE
    v_months := CASE
      WHEN p_frequency = 'monthly' THEN p_index
      WHEN p_frequency = 'quarterly' THEN p_index * 3
      ELSE p_index * 12
    END;
    v_year := EXTRACT(YEAR FROM p_anchor)::integer + ((EXTRACT(MONTH FROM p_anchor)::integer - 1 + v_months) / 12);
    v_month := ((EXTRACT(MONTH FROM p_anchor)::integer - 1 + v_months) % 12) + 1;
    v_last := EXTRACT(DAY FROM (make_date(v_year, v_month, 1) + INTERVAL '1 month - 1 day'))::integer;
    v_day := LEAST(EXTRACT(DAY FROM p_anchor)::integer, v_last);
    RETURN make_date(v_year, v_month, v_day);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_occurrences_through(
  p_commitment_id uuid,
  p_through date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row commitments%ROWTYPE;
  v_from date;
  v_date date;
  v_index integer := 0;
  v_inserted integer := 0;
  v_max integer := 5000;
  v_archived_on date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  SELECT * INTO v_row
  FROM commitments
  WHERE commitment_id = p_commitment_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commitment_not_found';
  END IF;

  IF v_row.archived_at IS NOT NULL THEN
    RETURN;
  END IF;

  v_from := COALESCE(v_row.materialized_through + 1, v_row.due_date);
  IF p_through < v_from THEN
    RETURN;
  END IF;

  v_archived_on := CASE WHEN v_row.archived_at IS NOT NULL THEN (v_row.archived_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date ELSE NULL END;

  LOOP
    v_date := public.commitment_occurrence_date(v_row.due_date, v_row.frequency, v_index);
    EXIT WHEN v_date > p_through;
    EXIT WHEN v_archived_on IS NOT NULL AND v_date >= v_archived_on;

    IF v_inserted >= v_max THEN
      RAISE EXCEPTION 'Occurrence materialization limit exceeded';
    END IF;

    IF v_date >= v_from THEN
      INSERT INTO commitment_occurrences (
        commitment_id, user_id, due_date, scheduled_amount, actual_amount, amount, amount_is_estimate
      ) VALUES (
        v_row.commitment_id, v_uid, v_date, v_row.amount, NULL, v_row.amount, v_row.amount_is_estimate
      )
      ON CONFLICT (commitment_id, due_date) DO NOTHING;
      v_inserted := v_inserted + 1;
    END IF;

    EXIT WHEN v_row.frequency = 'none';
    v_index := v_index + 1;
  END LOOP;

  UPDATE commitments
  SET materialized_through = GREATEST(COALESCE(materialized_through, v_row.due_date), p_through),
      updated_at = now()
  WHERE commitment_id = p_commitment_id AND user_id = v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_commitment(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_client_request_id uuid;
  v_existing commitments%ROWTYPE;
  v_row commitments%ROWTYPE;
  v_through date;
  v_frequency text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  v_client_request_id := NULLIF(p->>'client_request_id', '')::uuid;
  IF v_client_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM commitments
    WHERE user_id = v_uid AND client_request_id = v_client_request_id;
    IF FOUND THEN
      RETURN to_jsonb(v_existing);
    END IF;
  END IF;

  v_frequency := COALESCE(p->>'frequency', 'none');
  IF v_frequency NOT IN ('none', 'weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly') THEN
    RAISE EXCEPTION 'invalid_frequency';
  END IF;

  INSERT INTO commitments (
    user_id, name, amount, due_date, recurring, frequency, proof_image_path, category,
    status, amount_is_estimate, notes, schedule_effective_on, client_request_id, updated_at
  ) VALUES (
    v_uid,
    btrim(p->>'name'),
    (p->>'amount')::numeric,
    (p->>'due_date')::date,
    v_frequency <> 'none',
    v_frequency,
    NULLIF(p->>'proof_image_path', ''),
    COALESCE(p->>'category', 'other'),
    'upcoming',
    COALESCE((p->>'amount_is_estimate')::boolean, false),
    NULLIF(p->>'notes', ''),
    (p->>'due_date')::date,
    v_client_request_id,
    now()
  )
  RETURNING * INTO v_row;

  v_through := GREATEST(
    v_row.due_date,
    (date_trunc('month', public.malaysia_today()) + INTERVAL '1 month - 1 day')::date
  );
  PERFORM public.ensure_occurrences_through(v_row.commitment_id, v_through);

  SELECT * INTO v_row FROM commitments WHERE commitment_id = v_row.commitment_id;
  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_commitment_schedule(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := (p->>'commitment_id')::uuid;
  v_row commitments%ROWTYPE;
  v_effective date;
  v_today date := public.malaysia_today();
  v_expected timestamptz;
  v_frequency text;
  v_paid_count integer;
  v_through date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  SELECT * INTO v_row
  FROM commitments
  WHERE commitment_id = v_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commitment_not_found';
  END IF;
  IF v_row.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'archived_commitment';
  END IF;

  IF p ? 'expected_updated_at' AND NULLIF(p->>'expected_updated_at', '') IS NOT NULL THEN
    v_expected := (p->>'expected_updated_at')::timestamptz;
    IF v_row.updated_at IS DISTINCT FROM v_expected THEN
      RAISE EXCEPTION 'stale_commitment';
    END IF;
  END IF;

  v_effective := COALESCE(NULLIF(p->>'schedule_effective_on', '')::date, v_today);
  IF v_effective < v_today THEN
    v_effective := v_today;
  END IF;

  SELECT count(*) INTO v_paid_count
  FROM commitment_occurrences
  WHERE commitment_id = v_id
    AND user_id = v_uid
    AND due_date >= v_effective
    AND paid_at IS NOT NULL;

  IF v_paid_count > 0 THEN
    RAISE EXCEPTION 'paid_occurrences_block_revision';
  END IF;

  v_frequency := COALESCE(NULLIF(p->>'frequency', ''), v_row.frequency);

  UPDATE commitments SET
    name = COALESCE(NULLIF(btrim(p->>'name'), ''), name),
    amount = COALESCE(NULLIF(p->>'amount', '')::numeric, amount),
    due_date = COALESCE(NULLIF(p->>'due_date', '')::date, due_date),
    frequency = v_frequency,
    recurring = (v_frequency <> 'none'),
    proof_image_path = CASE WHEN p ? 'proof_image_path' THEN NULLIF(p->>'proof_image_path', '') ELSE proof_image_path END,
    category = COALESCE(NULLIF(p->>'category', ''), category),
    amount_is_estimate = COALESCE((p->>'amount_is_estimate')::boolean, amount_is_estimate),
    notes = CASE WHEN p ? 'notes' THEN NULLIF(p->>'notes', '') ELSE notes END,
    schedule_effective_on = v_effective,
    updated_at = now()
  WHERE commitment_id = v_id AND user_id = v_uid
  RETURNING * INTO v_row;

  DELETE FROM commitment_occurrences
  WHERE commitment_id = v_id
    AND user_id = v_uid
    AND due_date >= v_effective
    AND paid_at IS NULL;

  -- Regenerate from effective date using the (possibly new) due_date/frequency.
  -- For schedule regeneration, temporarily treat due_date as the first occurrence on/after effective
  -- by inserting from the commitment's recurrence anchored at due_date, filtered >= effective.
  v_through := GREATEST(
    v_row.due_date,
    v_effective,
    (date_trunc('month', v_today) + INTERVAL '1 month - 1 day')::date
  );

  -- Reset materialization watermark so ensure regenerates from effective forward.
  UPDATE commitments
  SET materialized_through = CASE
        WHEN materialized_through IS NULL THEN NULL
        ELSE LEAST(materialized_through, v_effective - 1)
      END
  WHERE commitment_id = v_id AND user_id = v_uid;

  PERFORM public.ensure_occurrences_through(v_id, v_through);

  -- Drop any regenerated rows before effective (ensure may insert earlier anchor dates).
  DELETE FROM commitment_occurrences
  WHERE commitment_id = v_id
    AND user_id = v_uid
    AND due_date < v_effective
    AND paid_at IS NULL
    AND due_date >= v_today;

  SELECT * INTO v_row FROM commitments WHERE commitment_id = v_id AND user_id = v_uid;
  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_commitment(p_commitment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row commitments%ROWTYPE;
  v_today date := public.malaysia_today();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  SELECT * INTO v_row
  FROM commitments
  WHERE commitment_id = p_commitment_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commitment_not_found';
  END IF;

  IF v_row.archived_at IS NOT NULL THEN
    RETURN to_jsonb(v_row);
  END IF;

  UPDATE commitments
  SET archived_at = now(), updated_at = now()
  WHERE commitment_id = p_commitment_id AND user_id = v_uid
  RETURNING * INTO v_row;

  DELETE FROM commitment_occurrences
  WHERE commitment_id = p_commitment_id
    AND user_id = v_uid
    AND due_date >= v_today
    AND paid_at IS NULL;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_occurrence_paid(
  p_commitment_id uuid,
  p_due_date date,
  p_actual_amount numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_commitment commitments%ROWTYPE;
  v_occ commitment_occurrences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  SELECT * INTO v_commitment
  FROM commitments
  WHERE commitment_id = p_commitment_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commitment_not_found';
  END IF;

  PERFORM public.ensure_occurrences_through(p_commitment_id, p_due_date);

  SELECT * INTO v_occ
  FROM commitment_occurrences
  WHERE commitment_id = p_commitment_id AND user_id = v_uid AND due_date = p_due_date
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'occurrence_not_found';
  END IF;

  IF v_occ.paid_at IS NOT NULL THEN
    RETURN to_jsonb(v_occ);
  END IF;

  IF v_occ.amount_is_estimate AND p_actual_amount IS NULL THEN
    RAISE EXCEPTION 'actual_amount_required';
  END IF;

  UPDATE commitment_occurrences
  SET
    paid_at = now(),
    actual_amount = COALESCE(p_actual_amount, scheduled_amount),
    amount = COALESCE(p_actual_amount, scheduled_amount),
    amount_is_estimate = CASE WHEN p_actual_amount IS NOT NULL THEN false ELSE amount_is_estimate END
  WHERE occurrence_id = v_occ.occurrence_id
  RETURNING * INTO v_occ;

  RETURN to_jsonb(v_occ);
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_occurrence_payment(
  p_commitment_id uuid,
  p_due_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_occ commitment_occurrences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM commitments WHERE commitment_id = p_commitment_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'commitment_not_found';
  END IF;

  SELECT * INTO v_occ
  FROM commitment_occurrences
  WHERE commitment_id = p_commitment_id AND user_id = v_uid AND due_date = p_due_date
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'occurrence_not_found';
  END IF;

  IF v_occ.paid_at IS NULL THEN
    RETURN to_jsonb(v_occ);
  END IF;

  UPDATE commitment_occurrences
  SET
    paid_at = NULL,
    actual_amount = NULL,
    amount = scheduled_amount
  WHERE occurrence_id = v_occ.occurrence_id
  RETURNING * INTO v_occ;

  RETURN to_jsonb(v_occ);
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_pending_evidence()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  WITH doomed AS (
    DELETE FROM pending_evidence pe
    WHERE pe.status = 'pending'
      AND pe.created_at < now() - INTERVAL '24 hours'
      AND NOT EXISTS (
        SELECT 1 FROM commitments c
        WHERE c.proof_image_path = pe.evidence_path
      )
      AND NOT EXISTS (
        SELECT 1 FROM income_records i
        WHERE i.proof_image_path = pe.evidence_path
      )
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM doomed;
  RETURN COALESCE(v_count, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.malaysia_today() TO authenticated;
GRANT EXECUTE ON FUNCTION public.commitment_occurrence_date(date, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_occurrences_through(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_commitment(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_commitment_schedule(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_commitment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_occurrence_paid(uuid, date, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undo_occurrence_payment(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_pending_evidence() TO authenticated;
