-- Preserve the server-issued result of vision extraction with its uploaded proof.
-- Income records then derive their AI confidence from this row rather than a
-- browser-supplied value.
ALTER TABLE pending_evidence
  ADD COLUMN IF NOT EXISTS extraction_kind TEXT
    CHECK (extraction_kind IN ('income', 'commitment')),
  ADD COLUMN IF NOT EXISTS extraction_confidence NUMERIC(4,3)
    CHECK (extraction_confidence IS NULL OR (extraction_confidence >= 0 AND extraction_confidence <= 1)),
  ADD COLUMN IF NOT EXISTS extraction_completed_at TIMESTAMPTZ;
