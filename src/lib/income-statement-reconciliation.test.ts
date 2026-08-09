import { describe, expect, it } from "vitest";
import { reconcileIncomeStatement } from "./income-statement-reconciliation";

describe("reconcileIncomeStatement", () => {
  it("matches totals within one sen", () => {
    expect(reconcileIncomeStatement({ documentAccepted: true, statementTotal: 1250, recordedTotal: 1250.01, hasLowConfidenceName: false, integrityNeedsReview: false })).toEqual({ status: "matched", difference: 0.01 });
  });

  it("flags a different total", () => {
    expect(reconcileIncomeStatement({ documentAccepted: true, statementTotal: 1250, recordedTotal: 1200, hasLowConfidenceName: false, integrityNeedsReview: false })).toEqual({ status: "mismatch", difference: -50 });
  });

  it("requires review for an unnamed statement", () => {
    expect(reconcileIncomeStatement({ documentAccepted: true, statementTotal: 1250, recordedTotal: 1250, hasLowConfidenceName: true, integrityNeedsReview: false })).toEqual({ status: "needs_review", difference: 0 });
  });
});
