-- Rezeki Passport initial schema (Appendix A)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'BM',
  location TEXT,
  work_types TEXT[] NOT NULL DEFAULT '{}',
  goal TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS consent_logs (
  consent_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  consent_text TEXT NOT NULL,
  purpose TEXT NOT NULL,
  consented_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence_files (
  evidence_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  file_type TEXT NOT NULL,
  evidence_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  upload_date DATE NOT NULL DEFAULT current_date,
  period_start DATE,
  period_end DATE,
  status TEXT NOT NULL DEFAULT 'uploaded'
);

CREATE TABLE IF NOT EXISTS extracted_transactions (
  transaction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  evidence_id UUID REFERENCES evidence_files(evidence_id) ON DELETE SET NULL,
  date DATE NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'MYR',
  direction TEXT NOT NULL,
  source_type TEXT NOT NULL,
  proof_type TEXT,
  classification TEXT,
  description TEXT,
  confidence NUMERIC(4,3),
  duplicate_group_id UUID,
  included_in_income BOOLEAN NOT NULL DEFAULT true,
  user_confirmed BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS user_confirmed_transactions (
  transaction_id UUID PRIMARY KEY REFERENCES extracted_transactions(transaction_id) ON DELETE CASCADE,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS commitments (
  commitment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  due_date DATE NOT NULL,
  recurring BOOLEAN NOT NULL DEFAULT false,
  frequency TEXT
);

CREATE TABLE IF NOT EXISTS passport_summaries (
  passport_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  average_monthly_income NUMERIC(12,2),
  median_weekly_income NUMERIC(12,2),
  income_consistency TEXT,
  income_volatility TEXT,
  proof_confidence NUMERIC(4,3),
  main_sources TEXT[],
  raw_transactions_shared BOOLEAN NOT NULL DEFAULT false,
  disclaimer TEXT NOT NULL DEFAULT 'This is an income evidence summary, not a credit score or loan approval.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS share_links (
  share_token UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passport_id UUID NOT NULL REFERENCES passport_summaries(passport_id) ON DELETE CASCADE,
  share_mode TEXT NOT NULL DEFAULT 'basic',
  fields_shared TEXT[] NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ,
  revoked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_viewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS agent_runs (
  run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL,
  input_ref TEXT,
  output_json JSONB,
  confidence NUMERIC(4,3),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Demo policies: enable RLS; service role bypasses. Anon restricted for v1 demo cookie auth.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE extracted_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_confirmed_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE passport_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;

-- Storage bucket note: create private bucket "evidence" in Supabase dashboard or via API.
