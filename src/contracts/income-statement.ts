import { z } from "zod";
import { incomeSourceTypeSchema } from "./income";

export const statementFormatSchema = z.enum(["json", "pdf"]);

export const incomeStatementQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  format: statementFormatSchema.default("json"),
});

export const monthlyIncomeStatementSchema = z.object({
  title: z.literal("Monthly Income Statement"),
  identity: z.object({
    name: z.string().nullable(),
    passportNumber: z.string().nullable(),
    email: z.string().nullable(),
  }),
  period: z.object({
    month: z.string(),
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  generatedAt: z.string(),
  currency: z.literal("MYR"),
  lineItems: z.array(
    z.object({
      occurredOn: z.string().date(),
      sourceType: incomeSourceTypeSchema,
      sourceLabel: z.string(),
      description: z.string().nullable(),
      amount: z.number(),
      isVerified: z.boolean(),
    }),
  ),
  sourceTotals: z.array(
    z.object({
      sourceType: incomeSourceTypeSchema,
      sourceLabel: z.string(),
      total: z.number(),
      count: z.number().int().nonnegative(),
    }),
  ),
  grandTotal: z.number(),
  entryCount: z.number().int().nonnegative(),
  disclaimer: z.string(),
});

export type MonthlyIncomeStatement = z.infer<typeof monthlyIncomeStatementSchema>;
export type StatementFormat = z.infer<typeof statementFormatSchema>;
