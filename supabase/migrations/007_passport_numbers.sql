-- A permanent, server-issued passport number for every financial profile.
CREATE SEQUENCE IF NOT EXISTS public.rezeki_passport_number_seq;

CREATE OR REPLACE FUNCTION public.next_rezeki_passport_number()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  SELECT format(
    'RZK-%s-%s',
    to_char(current_date, 'YYYY'),
    lpad(nextval('public.rezeki_passport_number_seq')::text, 6, '0')
  );
$$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS passport_number text;

ALTER TABLE public.profiles
  ALTER COLUMN passport_number SET DEFAULT public.next_rezeki_passport_number();

UPDATE public.profiles
SET passport_number = public.next_rezeki_passport_number()
WHERE passport_number IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN passport_number SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_passport_number_key
  ON public.profiles (passport_number);

CREATE OR REPLACE FUNCTION public.ensure_rezeki_passport_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  value text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  UPDATE public.profiles
  SET passport_number = public.next_rezeki_passport_number()
  WHERE id = auth.uid() AND passport_number IS NULL
  RETURNING passport_number INTO value;

  IF value IS NULL THEN
    SELECT passport_number INTO value
    FROM public.profiles
    WHERE id = auth.uid();
  END IF;

  IF value IS NULL THEN
    RAISE EXCEPTION 'profile_not_found';
  END IF;

  RETURN value;
END;
$$;

GRANT USAGE, SELECT ON SEQUENCE public.rezeki_passport_number_seq TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_rezeki_passport_number() TO authenticated;
