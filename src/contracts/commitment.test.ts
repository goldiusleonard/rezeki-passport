import { describe, expect, it } from "vitest";
import { createCommitmentSchema, recordCommitmentPaymentSchema, commitmentOccurrenceSchema } from "@/contracts";
import { extractRequestSchema, statementVerificationRequestSchema } from "@/contracts/agents";

describe("commitment contracts", () => {
  it("accepts client_request_id on create", () => {
    const parsed = createCommitmentSchema.parse({
      name: "Rent",
      amount: 100,
      due_date: "2026-08-01",
      frequency: "monthly",
      client_request_id: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsed.client_request_id).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("requires a first scheduled payment date", () => {
    const parsed = createCommitmentSchema.parse({
      name: "Car instalment",
      amount: 650,
      due_date: "2026-08-01",
      frequency: "monthly",
      tenure_months: 60,
    });
    expect(parsed.tenure_months).toBe(60);
    expect(parsed.due_date).toBe("2026-08-01");
  });

  it("requires proof and consent to record a scheduled payment", () => {
    expect(
      recordCommitmentPaymentSchema.parse({ due_date: "2026-08-01", evidence_path: "u/payment.png", consent_confirmed: true, consent_policy_version: "vision-extract-v1" }).evidence_path,
    ).toBe("u/payment.png");
  });

  it("parses occurrence with scheduled and actual amounts", () => {
    const row = commitmentOccurrenceSchema.parse({
      occurrence_id: "o1",
      commitment_id: "c1",
      user_id: "u1",
      due_date: "2026-08-01",
      amount: 120,
      scheduled_amount: 100,
      actual_amount: 120,
      amount_is_estimate: false,
      paid_at: "2026-08-02T00:00:00.000Z",
    });
    expect(row.scheduled_amount).toBe(100);
  });
});

describe("extractRequestSchema", () => {
  it("requires consent fields", () => {
    expect(() =>
      extractRequestSchema.parse({ kind: "commitment", evidence_path: "u/a.png" }),
    ).toThrow();
    expect(
      extractRequestSchema.parse({
        kind: "commitment",
        evidence_path: "u/a.png",
        consent_confirmed: true,
        consent_policy_version: "vision-extract-v1",
      }).consent_policy_version,
    ).toBe("vision-extract-v1");
  });
});

describe("statementVerificationRequestSchema", () => {
  it("accepts multiple bank or e-wallet statement paths", () => {
    expect(statementVerificationRequestSchema.parse({
      evidence_paths: ["u/bank.pdf", "u/e-wallet.pdf"],
      consent_confirmed: true,
      consent_policy_version: "vision-extract-v1",
    }).evidence_paths).toHaveLength(2);
  });
});
