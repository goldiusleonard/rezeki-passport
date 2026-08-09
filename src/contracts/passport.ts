import { z } from "zod";

export const consistencySchema = z.enum([
  "low",
  "medium",
  "medium_high",
  "high",
]);
export const volatilitySchema = z.enum(["low", "medium", "high"]);

export const passportSummarySchema = z.object({
  passport_id: z.string(),
  user_id: z.string(),
  period_start: z.string(),
  period_end: z.string(),
  average_monthly_income: z.number().nullable().optional(),
  median_weekly_income: z.number().nullable().optional(),
  income_consistency: consistencySchema.nullable().optional(),
  income_volatility: volatilitySchema.nullable().optional(),
  proof_confidence: z.number().nullable().optional(),
  main_sources: z.array(z.string()).default([]),
  raw_transactions_shared: z.boolean().default(false),
  disclaimer: z.string(),
  plain_language_summary: z.string().optional(),
  summary_title: z.string().optional(),
  created_at: z.string().optional(),
});

export const shareModeSchema = z.enum([
  "basic",
  "rental",
  "cooperative",
  "custom",
]);

export const shareLinkSchema = z.object({
  share_token: z.string(),
  passport_id: z.string().optional(),
  qr_url: z.string(),
  share_mode: shareModeSchema,
  fields_shared: z.array(z.string()),
  expires_at: z.string().nullable().optional(),
  revoked: z.boolean().default(false),
});

export const createShareLinkSchema = z.object({
  passport_id: z.string(),
  share_mode: shareModeSchema.default("rental"),
  fields_shared: z.array(z.string()).min(1),
  expires_in_days: z.number().int().positive().default(14),
});

export const receiverViewSchema = z.object({
  user_name: z.string(),
  period: z.string(),
  average_monthly_income_range: z.string().optional(),
  income_consistency: z.string().optional(),
  main_sources: z.array(z.string()).optional(),
  proof_confidence: z.number().optional(),
  raw_transactions_shared: z.boolean().default(false),
  disclaimer: z.string(),
});

export type PassportSummary = z.infer<typeof passportSummarySchema>;
export type ShareLink = z.infer<typeof shareLinkSchema>;
export type ReceiverView = z.infer<typeof receiverViewSchema>;
