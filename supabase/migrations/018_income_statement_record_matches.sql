ALTER TABLE income_statement_verifications
  ADD COLUMN IF NOT EXISTS matched_income_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

CREATE INDEX IF NOT EXISTS income_statement_verifications_matched_income_ids_idx
  ON income_statement_verifications USING GIN (matched_income_ids);
