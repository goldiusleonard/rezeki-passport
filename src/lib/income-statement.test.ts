import { describe, expect, it } from "vitest";
import type { IncomeRecord } from "@/contracts";
import {
  assertCompletedMonth,
  assembleMonthlyIncomeStatement,
  formatMoneyMyr,
  incomeSourceLabelEn,
  isValidYearMonth,
  listCompletedMonths,
} from "./income-statement";

function incomeRecord(overrides: Partial<IncomeRecord> = {}): IncomeRecord {
  return {
    income_id: "00000000-0000-4000-8000-000000000001",
    user_id: "00000000-0000-4000-8000-000000000002",
    occurred_on: "2026-06-10",
    amount: 100,
    source_type: "cash",
    description: "Tips",
    proof_image_path: null,
    ai_extracted: false,
    confidence: null,
    proof_integrity_status: "not_applicable",
    proof_integrity_signals: [],
    created_at: "2026-06-10T08:00:00.000Z",
    ...overrides,
  };
}

describe("isValidYearMonth", () => {
  it("accepts YYYY-MM with month 01-12", () => {
    expect(isValidYearMonth("2026-06")).toBe(true);
    expect(isValidYearMonth("2026-13")).toBe(false);
    expect(isValidYearMonth("2026-6")).toBe(false);
  });
});

describe("assertCompletedMonth", () => {
  const now = new Date("2026-07-17T04:00:00.000Z"); // mid-day MYT July

  it("rejects the current Malaysia month", () => {
    expect(() => assertCompletedMonth("2026-07", now)).toThrow(/completed calendar months/i);
  });

  it("rejects future months", () => {
    expect(() => assertCompletedMonth("2026-08", now)).toThrow(/completed calendar months/i);
  });

  it("accepts prior months", () => {
    expect(() => assertCompletedMonth("2026-06", now)).not.toThrow();
  });

  it("rejects invalid month strings", () => {
    expect(() => assertCompletedMonth("2026-13", now)).toThrow();
  });

  it("uses Malaysia calendar month near UTC midnight on the 1st", () => {
    // 2026-07-31 17:00 UTC = 2026-08-01 01:00 MYT → current month is August
    const nearBoundary = new Date("2026-07-31T17:00:00.000Z");
    expect(() => assertCompletedMonth("2026-08", nearBoundary)).toThrow(/completed calendar months/i);
    expect(() => assertCompletedMonth("2026-07", nearBoundary)).not.toThrow();
  });
});

describe("listCompletedMonths", () => {
  it("returns newest-first completed months excluding current", () => {
    const months = listCompletedMonths(3, new Date("2026-07-17T04:00:00.000Z"));
    expect(months).toEqual(["2026-06", "2026-05", "2026-04"]);
  });
});

describe("incomeSourceLabelEn", () => {
  it("maps all source types", () => {
    expect(incomeSourceLabelEn("gig_platform")).toBe("Gig platform");
    expect(incomeSourceLabelEn("duitnow_qr_sale")).toBe("DuitNow QR sale");
    expect(incomeSourceLabelEn("bank_transfer")).toBe("Bank transfer");
    expect(incomeSourceLabelEn("e_wallet")).toBe("E-wallet");
    expect(incomeSourceLabelEn("cash")).toBe("Cash");
  });
});

describe("assembleMonthlyIncomeStatement", () => {
  it("aggregates line items, source totals, and grand total", () => {
    const statement = assembleMonthlyIncomeStatement({
      identity: { name: "Aisha", passportNumber: "RZK-2026-000001", email: "a@example.com" },
      month: "2026-06",
      generatedAt: "2026-07-17T08:00:00.000Z",
      records: [
        incomeRecord({
          occurred_on: "2026-06-15",
          amount: 50.25,
          source_type: "e_wallet",
          description: "Grab",
          created_at: "2026-06-15T10:00:00.000Z",
        }),
        incomeRecord({
          occurred_on: "2026-06-10",
          amount: 100,
          source_type: "cash",
          description: "Tips",
          created_at: "2026-06-10T08:00:00.000Z",
        }),
        incomeRecord({
          occurred_on: "2026-06-10",
          amount: 20,
          source_type: "cash",
          description: "Extra",
          created_at: "2026-06-10T09:00:00.000Z",
        }),
      ],
    });

    expect(statement.title).toBe("Monthly Income Statement");
    expect(statement.period).toEqual({
      month: "2026-06",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(statement.grandTotal).toBe(170.25);
    expect(statement.entryCount).toBe(3);
    expect(statement.lineItems.map((row) => row.amount)).toEqual([100, 20, 50.25]);
    expect(statement.lineItems.every((row) => row.isVerified === false)).toBe(true);
    expect(statement.sourceTotals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sourceType: "cash", total: 120, count: 2 }),
        expect.objectContaining({ sourceType: "e_wallet", total: 50.25, count: 1 }),
      ]),
    );
    expect(statement.disclaimer).toMatch(/not an employer payslip/i);
  });

  it("supports empty months", () => {
    const statement = assembleMonthlyIncomeStatement({
      identity: { name: null, passportNumber: null, email: null },
      month: "2026-05",
      generatedAt: "2026-07-17T08:00:00.000Z",
      records: [],
    });
    expect(statement.grandTotal).toBe(0);
    expect(statement.entryCount).toBe(0);
    expect(statement.lineItems).toEqual([]);
    expect(statement.sourceTotals).toEqual([]);
  });
});

describe("formatMoneyMyr", () => {
  it("formats to two decimal places with thousands separators", () => {
    expect(formatMoneyMyr(100)).toBe("100.00");
    expect(formatMoneyMyr(50.25)).toBe("50.25");
    expect(formatMoneyMyr(1234.56)).toBe("1,234.56");
  });
});
