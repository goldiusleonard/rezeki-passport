import { describe, expect, it } from "vitest";
import type { Commitment, IncomeRecord } from "@/contracts";
import { generateOccurrenceDates } from "./commitments";
import { buildMonthlySummary } from "./summary";

function incomeRecord(overrides: Partial<IncomeRecord> = {}): IncomeRecord {
  return {
    income_id: "00000000-0000-4000-8000-000000000001",
    user_id: "00000000-0000-4000-8000-000000000002",
    occurred_on: "2026-07-01",
    amount: 120,
    source_type: "cash",
    proof_image_path: null,
    ai_extracted: false,
    confidence: null,
    proof_integrity_status: "not_applicable",
    proof_integrity_signals: [],
    created_at: "2026-07-01",
    ...overrides,
  };
}

function commitment(overrides: Partial<Commitment> = {}): Commitment {
  return {
    commitment_id: "00000000-0000-4000-8000-000000000003",
    user_id: "00000000-0000-4000-8000-000000000002",
    name: "Rent",
    category: "rent",
    amount: 100,
    due_date: "2026-07-01",
    recurring: true,
    frequency: "monthly",
    proof_image_path: null,
    status: "upcoming",
    amount_is_estimate: false,
    notes: null,
    tenure_months: null,
    archived_at: null,
    created_at: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("monthly summary", () => {
  it("uses coverage thresholds for the active commitment profile", () => {
    const result = buildMonthlySummary(
      [incomeRecord()],
      [commitment()],
      1,
      new Date("2026-07-16"),
    );

    expect(result.months[0]).toMatchObject({
      commitment_total: 100,
      commitment_count: 1,
      coverage_level: "green",
    });
  });

  it("marks income with no commitments as fully covered", () => {
    const result = buildMonthlySummary([incomeRecord({ amount: 22.2 })], [], 1, new Date("2026-07-16"));

    expect(result.months[0]).toMatchObject({
      income_total: 22.2,
      commitment_total: 0,
      coverage_level: "green",
    });
  });

  it("keeps a weekly profile at four payments in a five-week calendar month", () => {
    // A Wednesday-anchored weekly schedule has five dates in July 2026.
    // The affordability profile must still use its fixed four-week conversion.
    expect(generateOccurrenceDates({
      due_date: "2026-07-01",
      recurring: true,
      frequency: "weekly",
      archived_at: null,
    }, "2026-07-31")).toHaveLength(5);

    const result = buildMonthlySummary(
      [],
      [commitment({ amount: 500, frequency: "weekly", due_date: "2026-07-01" })],
      1,
      new Date("2026-07-17"),
    );

    expect(result.months[0]).toMatchObject({
      month: "2026-07",
      commitment_total: 2_000,
      commitment_count: 1,
    });
  });

  it("starts profiles in their anchor month and excludes archived and one-time records", () => {
    const result = buildMonthlySummary(
      [],
      [
        commitment({ commitment_id: "monthly", amount: 300, due_date: "2026-06-01" }),
        commitment({ commitment_id: "weekly", amount: 500, frequency: "weekly", due_date: "2026-07-01" }),
        commitment({ commitment_id: "archived", amount: 999, archived_at: "2026-07-01T00:00:00.000Z" }),
        commitment({ commitment_id: "one-time", amount: 999, recurring: false, frequency: "none" }),
      ],
      2,
      new Date("2026-07-17"),
    );

    expect(result.months).toMatchObject([
      { month: "2026-06", commitment_total: 300, commitment_count: 1 },
      { month: "2026-07", commitment_total: 2_300, commitment_count: 2 },
    ]);
  });
});
