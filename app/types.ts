/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SourceType = "gig_platform" | "duitnow_qr_sale" | "bank_transfer" | "e_wallet" | "cash";

export type CommitmentCategory = "instalment" | "rent" | "utility" | "loan" | "insurance" | "other";

export type CommitmentStatus = "upcoming" | "paid" | "overdue";

export type FrequencyType = "weekly" | "monthly" | "none" | null;

export interface IncomeRecord {
  income_id: string;
  user_id: string;
  occurred_on: string; // YYYY-MM-DD
  amount: number;
  source_type: SourceType;
  description: string;
  proof_image_path: string | null;
  ai_extracted: boolean;
  confidence: "strong" | "needs_check" | null; // Phrased as "Strong proof" or "Needs check"
  possible_duplicate_of: string | null; // income_id
  created_at: string;
}

export interface CommitmentRecord {
  commitment_id: string;
  user_id: string;
  name: string;
  category: CommitmentCategory;
  amount: number;
  due_date: string; // YYYY-MM-DD
  recurring: boolean;
  frequency: FrequencyType;
  proof_image_path: string | null;
  status: CommitmentStatus;
  created_at: string;
}

export interface MonthSummary {
  month: string; // YYYY-MM
  income_total: number;
  income_count: number;
  verified_income_total: number;
  verified_income_count: number;
  unverified_income_total: number;
  unverified_income_count: number;
  income_by_source: Record<SourceType, number>;
  commitment_total: number;
  commitment_count: number;
  net: number;
  coverage_ratio: number;
  coverage_level: "green" | "yellow" | "red" | "none";
  scheduled_commitment_count: number;
  paid_commitment_count: number;
  commitment_paid_rate: number | null;
}

export interface TotalsSummary {
  avg_monthly_income: number;
  best_month: string;
  worst_month: string;
  months_with_records: number;
  proof_coverage: number; // percentage e.g. 85 for 85%
}

export interface MonthlySummaryResponse {
  months: MonthSummary[];
  totals: TotalsSummary;
  has_income_records: boolean;
}

export interface UserProfile {
  user_id: string;
  name: string;
  email: string;
  work_types: string[]; // e-hailing rider, food delivery, weekend seller, freelance, other
  preferred_language: "BM" | "EN";
  goal: string;
}
