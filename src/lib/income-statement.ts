import type { IncomeRecord, IncomeSourceType, MonthlyIncomeStatement } from "@/contracts";
import { malaysiaMonth, monthBounds, shiftMonth } from "@/lib/commitments";
import { formatMyrAmount } from "@/lib/format";

const SOURCE_LABEL_EN: Record<IncomeSourceType, string> = {
  gig_platform: "Gig platform",
  duitnow_qr_sale: "DuitNow QR sale",
  bank_transfer: "Bank transfer",
  e_wallet: "E-wallet",
  cash: "Cash",
};

const DISCLAIMER =
  "This Monthly Income Statement is generated from self-reported income recorded in Rezeki Passport. It is not an employer payslip. It is intended for personal records and third-party reference.";

export function isValidYearMonth(month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const monthNumber = Number(month.slice(5));
  return monthNumber >= 1 && monthNumber <= 12;
}

export function assertCompletedMonth(month: string, now = new Date()): void {
  if (!isValidYearMonth(month)) {
    throw new Error("month must use YYYY-MM");
  }
  const current = malaysiaMonth(now);
  if (month >= current) {
    throw new Error("Only completed calendar months can be exported");
  }
}

export function listCompletedMonths(count: number, now = new Date()): string[] {
  const current = malaysiaMonth(now);
  return Array.from({ length: count }, (_, index) => shiftMonth(current, -(index + 1)));
}

export function incomeSourceLabelEn(sourceType: IncomeSourceType): string {
  return SOURCE_LABEL_EN[sourceType];
}

export function formatMoneyMyr(amount: number): string {
  return formatMyrAmount(amount);
}

type AssembleInput = {
  identity: MonthlyIncomeStatement["identity"];
  records: Array<
    Pick<IncomeRecord, "occurred_on" | "amount" | "source_type" | "description" | "created_at"> & { isVerified?: boolean }
  >;
  month: string;
  generatedAt: string;
};

export function assembleMonthlyIncomeStatement(input: AssembleInput): MonthlyIncomeStatement {
  const bounds = monthBounds(input.month);
  const sorted = [...input.records].sort((a, b) => {
    if (a.occurred_on !== b.occurred_on) return a.occurred_on.localeCompare(b.occurred_on);
    return a.created_at.localeCompare(b.created_at);
  });

  const lineItems = sorted.map((row) => ({
    occurredOn: row.occurred_on,
    sourceType: row.source_type,
    sourceLabel: incomeSourceLabelEn(row.source_type),
    description: row.description?.trim() ? row.description.trim() : null,
    amount: Number(row.amount),
    isVerified: row.isVerified ?? false,
  }));

  const totalsMap = new Map<IncomeSourceType, { total: number; count: number }>();
  for (const item of lineItems) {
    const current = totalsMap.get(item.sourceType) ?? { total: 0, count: 0 };
    current.total += item.amount;
    current.count += 1;
    totalsMap.set(item.sourceType, current);
  }

  const sourceTotals = [...totalsMap.entries()]
    .map(([sourceType, value]) => ({
      sourceType,
      sourceLabel: incomeSourceLabelEn(sourceType),
      total: value.total,
      count: value.count,
    }))
    .sort((a, b) => a.sourceLabel.localeCompare(b.sourceLabel));

  const grandTotal = lineItems.reduce((sum, row) => sum + row.amount, 0);

  return {
    title: "Monthly Income Statement",
    identity: input.identity,
    period: {
      month: input.month,
      startDate: bounds.start,
      endDate: bounds.endInclusive,
    },
    generatedAt: input.generatedAt,
    currency: "MYR",
    lineItems,
    sourceTotals,
    grandTotal,
    entryCount: lineItems.length,
    disclaimer: DISCLAIMER,
  };
}
