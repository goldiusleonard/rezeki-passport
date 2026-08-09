import { z } from "zod";

export const commitmentCategorySchema = z.enum([
  "housing",
  "vehicle_transport",
  "loan_financing",
  "credit_bnpl",
  "utilities_connectivity",
  "insurance_takaful",
  "education",
  "family_support",
  "business_work",
  "tax_statutory",
  "savings_contributions",
  "other",
  // Accepted for records created before the v2 commitments workflow.
  "instalment",
  "rent",
  "utility",
  "loan",
  "insurance",
]);

export const commitmentFrequencySchema = z.enum([
  "none",
  "weekly",
  "fortnightly",
  "monthly",
  "quarterly",
  "yearly",
]);

export const commitmentDateSchema = z
  .string()
  .date()
  .refine((value) => value >= "2000-01-01" && value <= "2100-12-31", {
    message: "Date must be between 2000 and 2100",
  });

export const commitmentSchema = z.object({
  commitment_id: z.string().min(1),
  user_id: z.string().min(1),
  name: z.string().min(1).max(120),
  amount: z.coerce.number().positive(),
  due_date: commitmentDateSchema,
  recurring: z.boolean().default(false),
  frequency: commitmentFrequencySchema.nullable().default("none"),
  proof_image_path: z.string().max(500).nullable().default(null),
  category: commitmentCategorySchema.default("other"),
  // Kept for backward compatibility. New UI status is derived per occurrence.
  status: z.enum(["upcoming", "paid", "overdue"]).default("upcoming"),
  amount_is_estimate: z.boolean().default(false),
  notes: z.string().max(500).nullable().default(null),
  tenure_months: z.coerce.number().int().min(1).max(600).nullable().default(null),
  archived_at: z.string().nullable().default(null),
  updated_at: z.string().optional(),
  schedule_effective_on: commitmentDateSchema.nullable().optional(),
  materialized_through: commitmentDateSchema.nullable().optional(),
  client_request_id: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
});

const commitmentInputFields = {
  name: z.string().trim().min(1, "Enter a name for this payment").max(120),
  amount: z.number().positive("Amount must be greater than RM 0").max(10_000_000),
  // Retained only for the pre-profile form and historical rows. The profile
  // API supplies its own internal compatibility anchor.
  due_date: commitmentDateSchema.optional(),
  frequency: commitmentFrequencySchema,
  proof_image_path: z.string().trim().min(1).max(500).nullable(),
  category: commitmentCategorySchema,
  amount_is_estimate: z.boolean(),
  notes: z.string().trim().max(500).nullable(),
  tenure_months: z.coerce.number().int().min(1, "Tenure must be at least one month").max(600).nullable(),
};

export const createCommitmentSchema = z.object({
  ...commitmentInputFields,
  due_date: commitmentDateSchema,
  // The profile screen always supplies a recurring frequency. `none` remains
  // accepted so historical records and the previous form can still be read.
  frequency: commitmentFrequencySchema.default("monthly"),
  tenure_months: commitmentInputFields.tenure_months.default(null),
  proof_image_path: commitmentInputFields.proof_image_path.default(null),
  category: commitmentCategorySchema.default("other"),
  amount_is_estimate: z.boolean().default(false),
  notes: commitmentInputFields.notes.default(null),
  client_request_id: z.string().uuid().optional(),
});

export const updateCommitmentSchema = z
  .object({
    ...commitmentInputFields,
    schedule_effective_on: commitmentDateSchema.optional(),
    expected_updated_at: z.string().datetime({ offset: true }).or(z.string().min(1)).optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "No changes provided" });

export const commitmentOccurrenceSchema = z.object({
  occurrence_id: z.string().min(1),
  commitment_id: z.string().min(1),
  user_id: z.string().min(1),
  due_date: commitmentDateSchema,
  amount: z.coerce.number().positive(),
  scheduled_amount: z.coerce.number().positive(),
  actual_amount: z.coerce.number().positive().nullable().default(null),
  amount_is_estimate: z.boolean().default(false),
  paid_at: z.string().nullable().default(null),
  payment_proof_path: z.string().max(500).nullable().default(null),
  payment_date: commitmentDateSchema.nullable().default(null),
  payment_verification_status: z.enum(["accepted", "rejected"]).nullable().default(null),
  payment_verification_reason: z.string().max(300).nullable().default(null),
  created_at: z.string().optional(),
});

export const recordCommitmentPaymentSchema = z.object({
  due_date: commitmentDateSchema,
  evidence_path: z.string().min(1).max(500),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("vision-extract-v1"),
});

export const commitmentMonthSchema = z.string().regex(/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/, "Invalid month");

export const commitmentsResponseSchema = z.object({
  month: commitmentMonthSchema,
  commitments: z.array(commitmentSchema),
  occurrences: z.array(commitmentOccurrenceSchema),
  overdue_occurrences: z.array(commitmentOccurrenceSchema),
  overdue_next_cursor: commitmentDateSchema.nullable().optional(),
  monthly_total: z.number().nonnegative().default(0),
  commitment_count: z.number().int().nonnegative().default(0),
});

export type CommitmentCategory = z.infer<typeof commitmentCategorySchema>;
export type CommitmentFrequency = z.infer<typeof commitmentFrequencySchema>;
export type Commitment = z.infer<typeof commitmentSchema>;
export type CreateCommitmentInput = z.infer<typeof createCommitmentSchema>;
export type UpdateCommitmentInput = z.infer<typeof updateCommitmentSchema>;
export type CommitmentOccurrence = z.infer<typeof commitmentOccurrenceSchema>;
export type CommitmentsResponse = z.infer<typeof commitmentsResponseSchema>;
