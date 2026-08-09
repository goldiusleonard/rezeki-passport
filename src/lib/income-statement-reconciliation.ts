export type StatementReconciliationStatus = "matched" | "mismatch" | "needs_review" | "rejected";

export function reconcileIncomeStatement(input: {
  documentAccepted: boolean;
  statementTotal: number | null;
  recordedTotal: number;
  hasLowConfidenceName: boolean;
  integrityNeedsReview: boolean;
}): { status: StatementReconciliationStatus; difference: number | null } {
  if (!input.documentAccepted) return { status: "rejected", difference: null };
  if (input.statementTotal === null || input.hasLowConfidenceName || input.integrityNeedsReview) {
    return { status: "needs_review", difference: input.statementTotal === null ? null : Number((input.recordedTotal - input.statementTotal).toFixed(2)) };
  }
  const difference = Number((input.recordedTotal - input.statementTotal).toFixed(2));
  return { status: Math.abs(difference) <= 0.01 ? "matched" : "mismatch", difference };
}
