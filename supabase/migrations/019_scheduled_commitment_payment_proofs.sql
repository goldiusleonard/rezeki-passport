-- Scheduled commitment payments require an accepted Gemini proof per occurrence.

ALTER TABLE public.commitment_occurrences
  ADD COLUMN IF NOT EXISTS payment_proof_path text,
  ADD COLUMN IF NOT EXISTS payment_date date,
  ADD COLUMN IF NOT EXISTS payment_verification_status text,
  ADD COLUMN IF NOT EXISTS payment_verification_reason text;

ALTER TABLE public.commitment_occurrences
  DROP CONSTRAINT IF EXISTS commitment_occurrences_payment_verification_status_check;
ALTER TABLE public.commitment_occurrences
  ADD CONSTRAINT commitment_occurrences_payment_verification_status_check
  CHECK (payment_verification_status IS NULL OR payment_verification_status IN ('accepted', 'rejected'));

ALTER TABLE public.vision_consent_logs
  DROP CONSTRAINT IF EXISTS vision_consent_logs_purpose_check;
ALTER TABLE public.vision_consent_logs
  ADD CONSTRAINT vision_consent_logs_purpose_check
  CHECK (purpose IN (
    'vision_extraction_income',
    'vision_extraction_commitment',
    'kyc_document_selfie_verification',
    'bank_statement_reconciliation',
    'income_statement_reconciliation',
    'commitment_statement_reconciliation',
    'commitment_payment_verification'
  ));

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
  v_due_date date := (p->>'due_date')::date;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  IF v_frequency NOT IN ('weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly') THEN RAISE EXCEPTION 'invalid_profile_frequency'; END IF;
  IF v_due_date IS NULL THEN RAISE EXCEPTION 'due_date_required'; END IF;
  IF v_request_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM commitments WHERE user_id = v_uid AND client_request_id = v_request_id;
    IF FOUND THEN RETURN to_jsonb(v_existing); END IF;
  END IF;
  INSERT INTO commitments (user_id, name, amount, due_date, recurring, frequency, proof_image_path, category, amount_is_estimate, notes, tenure_months, client_request_id, updated_at)
  VALUES (v_uid, btrim(p->>'name'), (p->>'amount')::numeric, v_due_date, true, v_frequency, NULLIF(p->>'proof_image_path', ''), COALESCE(NULLIF(p->>'category', ''), 'other'), COALESCE((p->>'amount_is_estimate')::boolean, false), NULLIF(p->>'notes', ''), NULLIF(p->>'tenure_months', '')::integer, v_request_id, now())
  RETURNING * INTO v_row;
  PERFORM public.ensure_occurrences_through(v_row.commitment_id, GREATEST(v_due_date, (date_trunc('month', public.malaysia_today()) + interval '1 month - 1 day')::date));
  SELECT * INTO v_row FROM commitments WHERE commitment_id = v_row.commitment_id;
  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_verified_occurrence_payment(
  p_commitment_id uuid, p_due_date date, p_actual_amount numeric, p_payment_date date,
  p_proof_path text, p_verification_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_uid uuid := auth.uid(); v_occ commitment_occurrences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  SELECT * INTO v_occ FROM commitment_occurrences WHERE commitment_id = p_commitment_id AND user_id = v_uid AND due_date = p_due_date FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'occurrence_not_found'; END IF;
  IF v_occ.paid_at IS NOT NULL THEN RAISE EXCEPTION 'occurrence_already_paid'; END IF;
  IF p_proof_path IS NULL OR p_payment_date IS NULL OR p_actual_amount IS NULL THEN RAISE EXCEPTION 'verified_payment_proof_required'; END IF;
  UPDATE commitment_occurrences SET paid_at = now(), actual_amount = p_actual_amount, amount = p_actual_amount,
    amount_is_estimate = false, payment_proof_path = p_proof_path, payment_date = p_payment_date,
    payment_verification_status = 'accepted', payment_verification_reason = left(p_verification_reason, 300)
  WHERE occurrence_id = v_occ.occurrence_id RETURNING * INTO v_occ;
  RETURN to_jsonb(v_occ);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_commitment_profile(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_verified_occurrence_payment(uuid, date, numeric, date, text, text) TO authenticated;
