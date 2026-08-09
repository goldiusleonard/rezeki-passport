-- A proof may be uploaded repeatedly while a user reviews it. Duplicates are
-- rejected at record save time once another proof with the same hash is attached.
DROP INDEX IF EXISTS pending_evidence_user_file_sha256_key;
