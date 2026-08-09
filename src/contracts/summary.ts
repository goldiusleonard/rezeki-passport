import { z } from "zod";

const monthlyRow = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/), income_total: z.number(), income_count: z.number(),
  income_by_source: z.record(z.string(), z.number()), commitment_total: z.number(),
  commitment_count: z.number(), net: z.number(), coverage_ratio: z.number().nullable(),
  coverage_level: z.enum(["green", "yellow", "red", "none"]),
  scheduled_commitment_count: z.number().int().nonnegative().default(0),
  paid_commitment_count: z.number().int().nonnegative().default(0),
  commitment_paid_rate: z.number().min(0).max(1).nullable().default(null),
});
export const monthlySummarySchema = z.object({
  months: z.array(monthlyRow),
  totals: z.object({ avg_monthly_income: z.number(), best_month: z.string(), worst_month: z.string(), months_with_records: z.number(), proof_coverage: z.number() }),
});
export type MonthlySummary = z.infer<typeof monthlySummarySchema>;
