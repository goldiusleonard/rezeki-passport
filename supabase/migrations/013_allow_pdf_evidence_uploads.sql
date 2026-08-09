-- Keep the Storage bucket policy aligned with the proof upload API.
-- PDFs are accepted for income and commitment OCR alongside supported images.
UPDATE storage.buckets
SET
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
WHERE id = 'evidence';
