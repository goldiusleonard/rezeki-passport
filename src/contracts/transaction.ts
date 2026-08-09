import { z } from "zod";

export const directionSchema = z.enum(["inflow", "outflow", "unknown"]);
export const sourceTypeSchema = z.enum([
  "gig_platform",
  "duitnow_qr_sale",
  "bank_transfer",
  "cash_log",
  "e_wallet",
]);
export const proofTypeSchema = z.enum(["screenshot", "csv", "manual"]);
export const classificationSchema = z.enum([
  "gig_income",
  "micro_sale_income",
  "service_income",
  "cash_income",
  "refund",
  "internal_transfer",
  "loan_received",
  "duplicate",
  "unknown",
]);

export const transactionSchema = z.object({
  transaction_id: z.string(),
  user_id: z.string(),
  evidence_id: z.string().nullable().optional(),
  date: z.string(),
  amount: z.number(),
  currency: z.string().default("MYR"),
  direction: directionSchema,
  source_type: sourceTypeSchema,
  proof_type: proofTypeSchema.nullable().optional(),
  classification: classificationSchema.nullable().optional(),
  description: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  duplicate_group_id: z.string().nullable().optional(),
  included_in_income: z.boolean().default(true),
  user_confirmed: z.boolean().default(false),
});

export const patchTransactionSchema = z.object({
  amount: z.number().positive().optional(),
  classification: classificationSchema.optional(),
  description: z.string().optional(),
  included_in_income: z.boolean().optional(),
  user_confirmed: z.boolean().optional(),
  date: z.string().optional(),
});

export type Transaction = z.infer<typeof transactionSchema>;
export type PatchTransactionInput = z.infer<typeof patchTransactionSchema>;
export type Classification = z.infer<typeof classificationSchema>;
export type SourceType = z.infer<typeof sourceTypeSchema>;
export type ProofType = z.infer<typeof proofTypeSchema>;
export type Direction = z.infer<typeof directionSchema>;
