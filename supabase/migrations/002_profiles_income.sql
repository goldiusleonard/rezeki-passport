-- v2: Auth-owned profiles and image-backed income records.
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'BM', location TEXT,
  work_types TEXT[] NOT NULL DEFAULT '{}', goal TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS income_records (
  income_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  occurred_on DATE NOT NULL, amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  source_type TEXT NOT NULL CHECK (source_type IN ('gig_platform','duitnow_qr_sale','bank_transfer','e_wallet','cash')),
  description TEXT, proof_image_path TEXT, ai_extracted BOOLEAN NOT NULL DEFAULT false,
  confidence NUMERIC(4,3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  possible_duplicate_of UUID REFERENCES income_records(income_id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS income_records_user_occurred_on_idx ON income_records (user_id, occurred_on);
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS proof_image_path TEXT;
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'other';
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'upcoming';
ALTER TABLE commitments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE commitments DROP CONSTRAINT IF EXISTS commitments_user_id_fkey;
ALTER TABLE commitments ADD CONSTRAINT commitments_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE commitments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own profile" ON profiles;
DROP POLICY IF EXISTS "own income" ON income_records;
DROP POLICY IF EXISTS "own commit" ON commitments;
CREATE POLICY "own profile" ON profiles FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "own income" ON income_records FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own commit" ON commitments FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
INSERT INTO storage.buckets (id, name, public) VALUES ('evidence', 'evidence', false) ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS "owner reads evidence" ON storage.objects;
DROP POLICY IF EXISTS "owner uploads evidence" ON storage.objects;
DROP POLICY IF EXISTS "owner deletes evidence" ON storage.objects;
CREATE POLICY "owner reads evidence" ON storage.objects FOR SELECT USING (bucket_id = 'evidence' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "owner uploads evidence" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'evidence' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "owner deletes evidence" ON storage.objects FOR DELETE USING (bucket_id = 'evidence' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE OR REPLACE VIEW v_monthly_income WITH (security_invoker = on) AS SELECT user_id, to_char(occurred_on, 'YYYY-MM') AS month, SUM(amount) AS income_total, COUNT(*) AS income_count FROM income_records GROUP BY user_id, to_char(occurred_on, 'YYYY-MM');
