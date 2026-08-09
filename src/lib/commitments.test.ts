import { describe, expect, it } from "vitest";
import {
  clampMonth,
  generateOccurrenceDates,
  sanitizeExtractedCommitmentName,
  shiftMonth,
  monthlyCommitmentAmount,
  monthlyCommitmentTotal,
  normaliseCommitmentCategory,
} from "./commitments";

describe("normaliseCommitmentCategory", () => {
  it("maps legacy categories to values accepted by the commitments constraint", () => {
    expect(normaliseCommitmentCategory("instalment")).toBe("vehicle_transport");
    expect(normaliseCommitmentCategory("rent")).toBe("housing");
    expect(normaliseCommitmentCategory("utility")).toBe("utilities_connectivity");
    expect(normaliseCommitmentCategory("loan")).toBe("loan_financing");
    expect(normaliseCommitmentCategory("insurance")).toBe("insurance_takaful");
  });
});

describe("generateOccurrenceDates", () => {
  it("throws when materialization would exceed the cap", () => {
    expect(() =>
      generateOccurrenceDates(
        {
          due_date: "2020-01-01",
          recurring: true,
          frequency: "weekly",
          archived_at: null,
        },
        "2100-12-31",
        { maxOccurrences: 10 },
      ),
    ).toThrow(/materialization limit/i);
  });

  it("generates from fromDate without rewriting earlier anchors", () => {
    const dates = generateOccurrenceDates(
      {
        due_date: "2026-01-15",
        recurring: true,
        frequency: "monthly",
        archived_at: null,
      },
      "2026-04-30",
      { fromDate: "2026-03-01" },
    );
    expect(dates[0]).toBe("2026-03-15");
    expect(dates).not.toContain("2026-01-15");
  });
});

describe("clampMonth", () => {
  it("clamps below and above range", () => {
    expect(clampMonth("1999-12")).toBe("2000-01");
    expect(clampMonth("2101-01")).toBe("2100-12");
    expect(clampMonth("2026-07")).toBe("2026-07");
  });
});

describe("sanitizeExtractedCommitmentName", () => {
  it("strips long digit runs", () => {
    expect(sanitizeExtractedCommitmentName("Maybank 123456789012")).toBe("Maybank");
  });
});

describe("monthlyCommitmentAmount", () => {
  it("uses the product's four-week month convention for every frequency", () => {
    expect(monthlyCommitmentAmount({ amount: 500, recurring: true, frequency: "weekly" })).toBe(2_000);
    expect(monthlyCommitmentAmount({ amount: 500, recurring: true, frequency: "fortnightly" })).toBe(1_000);
    expect(monthlyCommitmentAmount({ amount: 500, recurring: true, frequency: "monthly" })).toBe(500);
    expect(monthlyCommitmentAmount({ amount: 900, recurring: true, frequency: "quarterly" })).toBe(300);
    expect(monthlyCommitmentAmount({ amount: 1_200, recurring: true, frequency: "yearly" })).toBe(100);
    expect(monthlyCommitmentAmount({ amount: 500, recurring: false, frequency: "none" })).toBe(0);
  });

  it("uses the same convention for the API monthly total and ignores archived records", () => {
    expect(monthlyCommitmentTotal([
      { amount: 500, recurring: true, frequency: "weekly", archived_at: null },
      { amount: 500, recurring: true, frequency: "fortnightly", archived_at: null },
      { amount: 500, recurring: true, frequency: "monthly", archived_at: null },
      { amount: 900, recurring: true, frequency: "quarterly", archived_at: null },
      { amount: 1_200, recurring: true, frequency: "yearly", archived_at: null },
      { amount: 999, recurring: true, frequency: "weekly", archived_at: "2026-07-17T00:00:00.000Z" },
    ])).toBe(3_900);
  });
});

describe("shiftMonth with clamp", () => {
  it("does not leave the allowed window when used with clampMonth", () => {
    expect(clampMonth(shiftMonth("2000-01", -1))).toBe("2000-01");
    expect(clampMonth(shiftMonth("2100-12", 1))).toBe("2100-12");
  });
});
