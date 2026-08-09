-- A commitment is an affordability-profile item, not a payment ledger.
-- The original due-date and occurrence columns stay intact for existing rows;
-- profile writes use the current Malaysia date only as a legacy compatibility
-- anchor and never materialise or mark payment occurrences.

ALTER TABLE public.commitments
  ADD COLUMN IF NOT EXISTS tenure_months integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'commitments_tenure_months_valid'
      AND conrelid = 'public.commitments'::regclass
  ) THEN
    ALTER TABLE public.commitments
      ADD CONSTRAINT commitments_tenure_months_valid
      CHECK (tenure_months IS NULL OR tenure_months BETWEEN 1 AND 600);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_commitment_profile(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request_id uuid := NULLIF(p->>'client_request_id', '')::uuid;
  v_existing commitments%ROWTYPE;
  v_row commitments%ROWTYPE;
  v_frequency text := COALESCE(NULLIF(p->>'frequency', ''), 'monthly');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  IF v_frequency NOT IN ('weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly') THEN
    RAISE EXCEPTION 'invalid_profile_frequency';
  END IF;

  IF v_request_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM commitments
    WHERE user_id = v_uid AND client_request_id = v_request_id;
    IF FOUND THEN
      RETURN to_jsonb(v_existing);
    END IF;
  END IF;

  INSERT INTO commitments (
    user_id, name, amount, due_date, recurring, frequency, proof_image_path, category,
    amount_is_estimate, notes, tenure_months, client_request_id, updated_at
  ) VALUES (
    v_uid,
    btrim(p->>'name'),
    (p->>'amount')::numeric,
    public.malaysia_today(),
    true,
    v_frequency,
    NULLIF(p->>'proof_image_path', ''),
    COALESCE(NULLIF(p->>'category', ''), 'other'),
    COALESCE((p->>'amount_is_estimate')::boolean, false),
    NULLIF(p->>'notes', ''),
    NULLIF(p->>'tenure_months', '')::integer,
    v_request_id,
    now()
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_commitment_profile(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := (p->>'commitment_id')::uuid;
  v_row commitments%ROWTYPE;
  v_frequency text;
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

  IF p ? 'expected_updated_at'
     AND v_row.updated_at <> (p->>'expected_updated_at')::timestamptz THEN
    RAISE EXCEPTION 'stale_commitment';
  END IF;

  v_frequency := CASE
    WHEN p ? 'frequency' THEN NULLIF(p->>'frequency', '')
    ELSE v_row.frequency
  END;
  IF v_frequency NOT IN ('weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly') THEN
    RAISE EXCEPTION 'invalid_profile_frequency';
  END IF;

  UPDATE commitments
  SET
    name = CASE WHEN p ? 'name' THEN btrim(p->>'name') ELSE name END,
    amount = CASE WHEN p ? 'amount' THEN (p->>'amount')::numeric ELSE amount END,
    category = CASE WHEN p ? 'category' THEN p->>'category' ELSE category END,
    frequency = v_frequency,
    recurring = true,
    proof_image_path = CASE WHEN p ? 'proof_image_path' THEN NULLIF(p->>'proof_image_path', '') ELSE proof_image_path END,
    amount_is_estimate = CASE WHEN p ? 'amount_is_estimate' THEN (p->>'amount_is_estimate')::boolean ELSE amount_is_estimate END,
    notes = CASE WHEN p ? 'notes' THEN NULLIF(p->>'notes', '') ELSE notes END,
    tenure_months = CASE WHEN p ? 'tenure_months' THEN NULLIF(p->>'tenure_months', '')::integer ELSE tenure_months END,
    updated_at = now()
  WHERE commitment_id = v_id AND user_id = v_uid
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_commitment_profile(p_commitment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row commitments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  DELETE FROM commitments
  WHERE commitment_id = p_commitment_id AND user_id = v_uid
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commitment_not_found';
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_commitment_profile(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_commitment_profile(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_commitment_profile(uuid) TO authenticated;
