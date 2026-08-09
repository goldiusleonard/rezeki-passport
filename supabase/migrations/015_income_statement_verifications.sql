CREATE TABLE IF NOT EXISTS income_statement_verifications (
  verification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  evidence_path TEXT NOT NULL UNIQUE,
  period_start DATE,
  period_end DATE,
  statement_income_total NUMERIC(12,2),
  recorded_income_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  difference NUMERIC(12,2),
  status TEXT NOT NULL CHECK (status IN ('matched', 'mismatch', 'needs_review', 'rejected')),
  confidence NUMERIC(4,3),
  warnings TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (period_end IS NULL OR period_start IS NULL OR period_end >= period_start)
);

CREATE INDEX IF NOT EXISTS income_statement_verifications_user_created_idx
  ON income_statement_verifications (user_id, created_at DESC);

ALTER TABLE income_statement_verifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own statement verification select" ON income_statement_verifications;
CREATE POLICY "own statement verification select" ON income_statement_verifications
  FOR SELECT USING (auth.uid() = user_id);
REVOKE INSERT, UPDATE, DELETE ON income_statement_verifications FROM authenticated;
GRANT SELECT ON income_statement_verifications TO authenticated;

ALTER TABLE vision_consent_logs DROP CONSTRAINT IF EXISTS vision_consent_logs_purpose_check;
ALTER TABLE vision_consent_logs ADD CONSTRAINT vision_consent_logs_purpose_check
  CHECK (purpose IN ('vision_extraction_income', 'vision_extraction_commitment', 'kyc_document_selfie_verification', 'income_statement_reconciliation'));
