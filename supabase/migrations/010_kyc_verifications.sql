-- KYC images are private evidence. The automated result is a consistency signal,
-- not a government identity decision.
CREATE TABLE IF NOT EXISTS kyc_verifications (
  verification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  id_image_path TEXT NOT NULL,
  selfie_image_path TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('verified', 'needs_review', 'rejected')),
  document_readable BOOLEAN NOT NULL,
  selfie_present BOOLEAN NOT NULL,
  face_consistent BOOLEAN NOT NULL,
  warnings TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS kyc_verifications_user_created_idx ON kyc_verifications (user_id, created_at DESC);
ALTER TABLE kyc_verifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own kyc verification select" ON kyc_verifications;
CREATE POLICY "own kyc verification select" ON kyc_verifications FOR SELECT USING (auth.uid() = user_id);
REVOKE INSERT, UPDATE, DELETE ON kyc_verifications FROM authenticated;
GRANT SELECT ON kyc_verifications TO authenticated;

ALTER TABLE vision_consent_logs DROP CONSTRAINT IF EXISTS vision_consent_logs_purpose_check;
ALTER TABLE vision_consent_logs ADD CONSTRAINT vision_consent_logs_purpose_check
  CHECK (purpose IN ('vision_extraction_income', 'vision_extraction_commitment', 'kyc_document_selfie_verification'));
