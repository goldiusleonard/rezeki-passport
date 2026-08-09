-- Persist the server-issued document type and ownership decision so records
-- cannot be created by bypassing the browser validation.
ALTER TABLE pending_evidence
  ADD COLUMN IF NOT EXISTS document_verification_status TEXT
    CHECK (document_verification_status IN ('accepted', 'rejected')),
  ADD COLUMN IF NOT EXISTS document_rejection_reasons TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
