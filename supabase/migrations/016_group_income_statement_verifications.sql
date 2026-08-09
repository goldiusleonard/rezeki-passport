ALTER TABLE income_statement_verifications
  ADD COLUMN IF NOT EXISTS verification_group_id UUID;

UPDATE income_statement_verifications
SET verification_group_id = gen_random_uuid()
WHERE verification_group_id IS NULL;

ALTER TABLE income_statement_verifications
  ALTER COLUMN verification_group_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS income_statement_verifications_group_idx
  ON income_statement_verifications (user_id, verification_group_id);
