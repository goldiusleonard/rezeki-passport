import { z } from "zod";
import { transactionSchema } from "./transaction";

export const documentParsingOutputSchema = z.object({
  document_type: z.string(),
  date_range: z.object({
    start: z.string().nullable(),
    end: z.string().nullable(),
  }),
  transactions: z.array(transactionSchema.partial().extend({
    date: z.string(),
    amount: z.number(),
    currency: z.string().default("MYR"),
    direction: z.enum(["inflow", "outflow", "unknown"]),
    source_type: z.string(),
    description: z.string().optional(),
  })),
  warnings: z.array(z.string()).default([]),
});

export const incomeAnalysisSchema = z.object({
  average_monthly_income: z.number(),
  median_weekly_income: z.number(),
  volatility: z.enum(["low", "medium", "high"]),
  source_diversity: z.number().int(),
  best_earning_days: z.array(z.string()),
  data_completeness: z.number().min(0).max(1),
});

export const cashflowForecastSchema = z.object({
  expected_income: z.number(),
  upcoming_commitments: z.number(),
  shortfall: z.number(),
  risk_level: z.enum(["green", "yellow", "red"]),
  suggested_daily_reserve: z.number(),
});

export const rezekiSplitSchema = z.object({
  usable_cash: z.number(),
  emergency_fund: z.number(),
  maintenance_reserve: z.number(),
  tax_reserve: z.number(),
  protection_reminder: z.number(),
  instalment_buffer: z.number(),
});

export const passportAgentOutputSchema = z.object({
  passport_id: z.string(),
  summary_title: z.string(),
  plain_language_summary: z.string(),
  key_metrics: z.record(z.string(), z.unknown()),
  receiver_disclaimer: z.string(),
  hidden_fields: z.array(z.string()),
});

export type DocumentParsingOutput = z.infer<typeof documentParsingOutputSchema>;
export type IncomeAnalysis = z.infer<typeof incomeAnalysisSchema>;
export type CashflowForecast = z.infer<typeof cashflowForecastSchema>;
export type RezekiSplit = z.infer<typeof rezekiSplitSchema>;
export type PassportAgentOutput = z.infer<typeof passportAgentOutputSchema>;

export const incomeExtractionPrefillSchema = z.object({
  occurred_on: z.string().date().optional(),
  amount: z.number().positive().optional(),
  source_type: z.enum(["gig_platform", "duitnow_qr_sale", "bank_transfer", "e_wallet", "cash"]).optional(),
  description: z.string().max(500).optional(),
});

export const commitmentExtractionPrefillSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.enum(["housing", "vehicle_transport", "loan_financing", "credit_bnpl", "utilities_connectivity", "insurance_takaful", "education", "family_support", "business_work", "tax_statutory", "savings_contributions", "other", "instalment", "rent", "utility", "loan", "insurance"]).optional(),
  amount: z.number().positive().optional(),
  due_date: z.string().date().optional(),
  recurring: z.boolean().optional(),
});

export const extractRequestSchema = z.object({
  kind: z.enum(["income", "commitment"]),
  evidence_path: z.string().min(1),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("vision-extract-v1"),
});

export const statementVerificationRequestSchema = z.object({
  evidence_paths: z.array(z.string().min(1).max(500)).min(1).max(8),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("vision-extract-v1"),
});

export const commitmentPaymentVerificationRequestSchema = z.object({
  evidence_path: z.string().min(1).max(500),
  due_date: z.string().date(),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("vision-extract-v1"),
});

export const kycVerificationRequestSchema = z.object({
  id_image_path: z.string().min(1).max(500),
  selfie_image_path: z.string().min(1).max(500),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("kyc-v1"),
});

export const kycVerificationOutputSchema = z.object({
  status: z.enum(["verified", "needs_review", "rejected"]),
  document_readable: z.boolean(),
  selfie_present: z.boolean(),
  face_consistent: z.boolean(),
  warnings: z.array(z.string()).max(8),
});

export type KycVerificationOutput = z.infer<typeof kycVerificationOutputSchema>;

export const proofIntegrityStatusSchema = z.enum([
  "basic_checks_passed",
  "needs_review",
  "unavailable",
  "not_applicable",
]);

export const proofIntegritySignalSchema = z.enum([
  "visual_inconsistency",
  "synthetic_image_signals",
  "missing_transaction_details",
]);

export const proofIntegritySchema = z.object({
  status: proofIntegrityStatusSchema,
  signals: z.array(proofIntegritySignalSchema),
});

export const documentRejectionReasonSchema = z.enum([
  "unsupported_document_type",
  "document_not_in_user_name",
  "user_name_not_visible",
  "document_unreadable",
]);

export const documentVerificationSchema = z.object({
  status: z.enum(["accepted", "rejected"]),
  rejection_reasons: z.array(documentRejectionReasonSchema).max(4),
});

export const incomeExtractionOutputSchema = z.object({
  kind: z.literal("income"),
  prefill: incomeExtractionPrefillSchema,
  confidence: z.number().min(0).max(1),
  integrity: proofIntegritySchema,
  warnings: z.array(z.string()),
  document_verification: documentVerificationSchema,
});

export const bankStatementExtractionOutputSchema = z.object({
  period_start: z.string().date().nullable(),
  period_end: z.string().date().nullable(),
  income_credits: z.array(z.object({
    occurred_on: z.string().date(),
    amount: z.number().positive(),
  })).max(100),
  confidence: z.number().min(0).max(1),
  integrity: proofIntegritySchema,
  warnings: z.array(z.string()).max(8),
  document_verification: documentVerificationSchema,
});

export const commitmentStatementExtractionOutputSchema = z.object({
  period_start: z.string().date().nullable(),
  period_end: z.string().date().nullable(),
  debited_commitment_total: z.number().positive().nullable(),
  debited_commitment_count: z.number().int().nonnegative(),
  confidence: z.number().min(0).max(1),
  integrity: proofIntegritySchema,
  warnings: z.array(z.string()).max(8),
  document_verification: documentVerificationSchema,
});

export const commitmentExtractionOutputSchema = z.object({
  kind: z.literal("commitment"),
  prefill: commitmentExtractionPrefillSchema,
  confidence: z.number().min(0).max(1),
  integrity: proofIntegritySchema,
  warnings: z.array(z.string()),
  document_verification: documentVerificationSchema,
});

export const commitmentPaymentVerificationOutputSchema = z.object({
  valid: z.boolean(),
  payment_date: z.string().date().nullable(),
  amount: z.number().positive().nullable(),
  confidence: z.number().min(0).max(1),
  reason: z.string().max(300),
  document_verification: documentVerificationSchema,
});

export const extractionOutputSchema = z.discriminatedUnion("kind", [
  incomeExtractionOutputSchema,
  commitmentExtractionOutputSchema,
]);

export type IncomeExtractionOutput = z.infer<typeof incomeExtractionOutputSchema>;
export type BankStatementExtractionOutput = z.infer<typeof bankStatementExtractionOutputSchema>;
export type CommitmentStatementExtractionOutput = z.infer<typeof commitmentStatementExtractionOutputSchema>;
export type CommitmentExtractionOutput = z.infer<typeof commitmentExtractionOutputSchema>;
export type CommitmentPaymentVerificationOutput = z.infer<typeof commitmentPaymentVerificationOutputSchema>;
export type ExtractionOutput = z.infer<typeof extractionOutputSchema>;
export type ProofIntegrity = z.infer<typeof proofIntegritySchema>;
