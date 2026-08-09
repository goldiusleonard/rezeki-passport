import { z } from "zod";
import { proofIntegritySignalSchema, proofIntegrityStatusSchema } from "./agents";

export const incomeSourceTypeSchema = z.enum([
  "gig_platform", "duitnow_qr_sale", "bank_transfer", "e_wallet", "cash",
]);

export const incomeRecordSchema = z.object({
  income_id: z.string().uuid(),
  user_id: z.string().uuid(),
  occurred_on: z.string().date(),
  amount: z.number().positive(),
  source_type: incomeSourceTypeSchema,
  description: z.string().max(500).nullable().optional(),
  proof_image_path: z.string().nullable(),
  ai_extracted: z.boolean().default(false),
  confidence: z.number().min(0).max(1).nullable(),
  proof_integrity_status: proofIntegrityStatusSchema.default("unavailable"),
  proof_integrity_signals: z.array(proofIntegritySignalSchema).default([]),
  possible_duplicate_of: z.string().uuid().nullable().optional(),
  created_at: z.string(),
});

export const createIncomeSchema = incomeRecordSchema.omit({
  income_id: true,
  user_id: true,
  ai_extracted: true,
  confidence: true,
  proof_integrity_status: true,
  proof_integrity_signals: true,
  possible_duplicate_of: true,
  created_at: true,
}).extend({ description: z.string().max(500).optional() });
export const patchIncomeSchema = createIncomeSchema.partial();
export type IncomeRecord = z.infer<typeof incomeRecordSchema>;
export type IncomeSourceType = z.infer<typeof incomeSourceTypeSchema>;
