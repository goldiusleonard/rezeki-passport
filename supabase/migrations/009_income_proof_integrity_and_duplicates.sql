-- Store the server-issued basic visual integrity assessment alongside the
-- extraction result. It is a risk signal only; it does not prove authenticity.
ALTER TABLE pending_evidence
  ADD COLUMN IF NOT EXISTS file_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS integrity_status TEXT
    CHECK (integrity_status IN ('basic_checks_passed', 'needs_review', 'unavailable')),
  ADD COLUMN IF NOT EXISTS integrity_signals TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX IF NOT EXISTS pending_evidence_user_file_sha256_key
  ON pending_evidence (user_id, file_sha256)
  WHERE file_sha256 IS NOT NULL;

ALTER TABLE income_records
  ADD COLUMN IF NOT EXISTS proof_integrity_status TEXT NOT NULL DEFAULT 'unavailable'
    CHECK (proof_integrity_status IN ('basic_checks_passed', 'needs_review', 'unavailable', 'not_applicable')),
  ADD COLUMN IF NOT EXISTS proof_integrity_signals TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE income_records
SET proof_integrity_status = 'not_applicable'
WHERE source_type = 'cash' AND proof_integrity_status = 'unavailable';
