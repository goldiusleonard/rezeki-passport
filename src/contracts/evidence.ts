import { z } from "zod";

export const evidenceTypeSchema = z.enum([
  "bank_statement",
  "gig_payout_screenshot",
  "qr_receipt",
  "cash_log",
]);

export const fileTypeSchema = z.enum(["csv", "image", "pdf"]);

export const evidenceStatusSchema = z.enum([
  "uploaded",
  "parsed",
  "failed",
]);

export const evidenceFileSchema = z.object({
  evidence_id: z.string(),
  user_id: z.string(),
  file_type: fileTypeSchema,
  evidence_type: evidenceTypeSchema,
  storage_path: z.string().optional(),
  upload_date: z.string(),
  period_start: z.string().nullable().optional(),
  period_end: z.string().nullable().optional(),
  status: evidenceStatusSchema,
});

export type EvidenceFile = z.infer<typeof evidenceFileSchema>;
export type EvidenceType = z.infer<typeof evidenceTypeSchema>;
