-- A verified identity is final. Enforce the rule at the database layer so a
-- client cannot submit another verification after a successful result.
CREATE OR REPLACE FUNCTION public.prevent_reverification_after_kyc_success()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.kyc_verifications
    WHERE user_id = NEW.user_id AND status = 'verified'
  ) THEN
    RAISE EXCEPTION 'kyc_already_verified';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_reverification_after_kyc_success ON public.kyc_verifications;
CREATE TRIGGER prevent_reverification_after_kyc_success
  BEFORE INSERT ON public.kyc_verifications
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_reverification_after_kyc_success();
