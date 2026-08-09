-- Public passport shares contain only the fields explicitly selected by the owner.
CREATE TABLE IF NOT EXISTS public.passport_shares (
  token UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '14 days'),
  revoked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_viewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS passport_shares_owner_idx ON public.passport_shares(owner_id);
CREATE INDEX IF NOT EXISTS passport_shares_expiry_idx ON public.passport_shares(expires_at);

ALTER TABLE public.passport_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owners manage passport shares" ON public.passport_shares;
CREATE POLICY "owners manage passport shares" ON public.passport_shares
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- The public verifier gets the stored, filtered JSON only. It never receives
-- the owner id, evidence paths, individual income records, or commitments.
CREATE OR REPLACE FUNCTION public.get_public_passport_share(p_token UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result JSONB;
BEGIN
  UPDATE public.passport_shares
  SET last_viewed_at = now()
  WHERE token = p_token
    AND revoked = false
    AND expires_at > now()
  RETURNING payload INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_passport_share(UUID) TO anon, authenticated;
