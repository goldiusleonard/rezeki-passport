import type {
  Commitment,
  IncomeRecord,
  MonthlySummary,
} from "@/contracts";
import { monthlyCommitmentAmount, monthlyCommitmentTotal } from "@/lib/commitments";

const monthKey = (date: Date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
const number = (value: unknown) => Number(value ?? 0);

function activeProfilesForMonth(commitments: Commitment[], month: string) {
  return commitments.filter((commitment) =>
    !commitment.archived_at
    && commitment.due_date.slice(0, 7) <= month
    && monthlyCommitmentAmount(commitment) > 0,
  );
}

export function buildMonthlySummary(
  income: IncomeRecord[],
  commitments: Commitment[],
  monthsCount: number,
  now = new Date(),
): MonthlySummary {
  const months = Array.from({ length: monthsCount }, (_, index) =>
    monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (monthsCount - 1 - index), 1))),
  );

  const rows = months.map((month) => {
    const records = income.filter((row) => row.occurred_on.slice(0, 7) === month);
    const activeCommitments = activeProfilesForMonth(commitments, month);
    const incomeTotal = records.reduce((sum, row) => sum + number(row.amount), 0);
    const commitmentTotal = monthlyCommitmentTotal(activeCommitments);
    const incomeBySource: Record<string, number> = {};

    for (const row of records) {
      incomeBySource[row.source_type] = (incomeBySource[row.source_type] ?? 0) + number(row.amount);
    }

    // With no commitments, recorded income is not at risk. Use the fully-covered
    // threshold instead of a null ratio so the dashboard does not show its
    // insufficient-income warning for an RM 0 commitment total.
    const ratio = commitmentTotal ? incomeTotal / commitmentTotal : incomeTotal ? 1.2 : 0;
    return {
      month,
      income_total: incomeTotal,
      income_count: records.length,
      income_by_source: incomeBySource,
      commitment_total: commitmentTotal,
      commitment_count: activeCommitments.length,
      net: incomeTotal - commitmentTotal,
      coverage_ratio: ratio,
      scheduled_commitment_count: 0,
      paid_commitment_count: 0,
      commitment_paid_rate: null,
      coverage_level:
        incomeTotal === 0 && commitmentTotal === 0 ? "none" as const : ratio >= 1.2 ? "green" as const : ratio >= 1 ? "yellow" as const : "red" as const,
    };
  });

  const withIncome = rows.filter((row) => row.income_count > 0);
  const ordered = [...rows].sort((a, b) => a.income_total - b.income_total);
  return {
    months: rows,
    totals: {
      avg_monthly_income: withIncome.length
        ? withIncome.reduce((sum, row) => sum + row.income_total, 0) / withIncome.length
        : 0,
      best_month: ordered.at(-1)?.month ?? "",
      worst_month: ordered[0]?.month ?? "",
      months_with_records: withIncome.length,
      proof_coverage: income.length
        ? income.filter((row) => row.proof_image_path).length / income.length
        : 0,
    },
  };
}
