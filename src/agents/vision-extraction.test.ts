import { describe, expect, it, vi } from "vitest";
import {
  extractCommitmentFromImage,
  extractBankStatementIncome,
  extractIncomeFromImage,
  getProofConfidenceLabel,
  verifyCommitmentPaymentProof,
} from "./vision-extraction";

// A tiny valid PNG fixture. The agent only needs opaque bytes; the mocked model response drives these unit tests.
const sampleProofImage = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL7WAAAAABJRU5ErkJggg==",
  "base64",
);

function modelResponse(value: unknown): Response {
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("vision proof extraction", () => {
  it("requests strict JSON and sanitises account numbers from an income description", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      expect(input).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
      expect(init?.headers).toMatchObject({ "x-goog-api-key": "test" });
      expect(request.generationConfig).toMatchObject({
        temperature: 0,
        responseMimeType: "application/json",
      });
      expect(request.generationConfig.responseJsonSchema.additionalProperties).toBe(false);
      expect(request.contents[0].parts[1].inline_data.mime_type).toBe("image/png");

      return modelResponse({
        occurred_on: "2026-07-12",
        amount: 286.4,
        source_type: "gig_platform",
        description: "Driver payout, account no: 1234 5678 9012",
        confidence: 0.91,
        integrity_status: "basic_checks_passed",
        integrity_signals: [],
        document_status: "accepted",
        rejection_reasons: [],
      });
    });

    await expect(extractIncomeFromImage(sampleProofImage, { apiKey: "test", mimeType: "image/png", fetcher })).resolves.toEqual({
      kind: "income",
      prefill: {
        occurred_on: "2026-07-12",
        amount: 286.4,
        source_type: "gig_platform",
        description: "Driver payout",
      },
      confidence: 0.91,
      integrity: { status: "basic_checks_passed", signals: [] },
      warnings: ["account_number_removed"],
      document_verification: { status: "accepted", rejection_reasons: [] },
    });
  });

  it("drops implausibly large values and still returns the remaining income prefill", async () => {
    const fetcher = vi.fn(async () => modelResponse({
      occurred_on: "2026-07-12",
      amount: 50_001,
      source_type: "e_wallet",
      description: null,
      confidence: 0.4,
      integrity_status: "needs_review",
      integrity_signals: ["missing_transaction_details"],
      document_status: "accepted",
      rejection_reasons: [],
    }));

    await expect(extractIncomeFromImage(sampleProofImage, { apiKey: "test", fetcher })).resolves.toEqual({
      kind: "income",
      prefill: { occurred_on: "2026-07-12", source_type: "e_wallet" },
      confidence: 0.4,
      integrity: { status: "needs_review", signals: ["missing_transaction_details"] },
      warnings: ["amount_exceeds_limit"],
      document_verification: { status: "accepted", rejection_reasons: [] },
    });
  });

  it("normalises a currency-formatted income amount returned by OCR", async () => {
    const fetcher = vi.fn(async () => modelResponse({
      occurred_on: "2026-07-12", amount: "RM 1,250.00", source_type: "bank_transfer", description: null,
      confidence: 0.9, integrity_status: "basic_checks_passed", integrity_signals: [],
      document_status: "accepted", rejection_reasons: [],
    }));

    await expect(extractIncomeFromImage(sampleProofImage, { apiKey: "test", fetcher })).resolves.toMatchObject({
      prefill: { amount: 1250 },
    });
  });

  it("rejects a document that is unrelated or not in the user's name", async () => {
    const fetcher = vi.fn(async () => modelResponse({
      occurred_on: null,
      amount: null,
      source_type: null,
      description: null,
      confidence: 0.8,
      integrity_status: "basic_checks_passed",
      integrity_signals: [],
      document_status: "rejected",
      rejection_reasons: ["unsupported_document_type", "document_not_in_user_name"],
    }));

    await expect(extractIncomeFromImage(sampleProofImage, { apiKey: "test", fetcher, expectedUserName: "Aisyah Ahmad" })).resolves.toMatchObject({
      prefill: {},
      document_verification: { status: "rejected", rejection_reasons: ["unsupported_document_type", "document_not_in_user_name"] },
    });
  });

  it("accepts a supported bank statement without a visible name at low confidence", async () => {
    const fetcher = vi.fn(async () => modelResponse({
      occurred_on: "2026-07-12", amount: 1250, source_type: "bank_transfer", description: "Incoming transfer",
      confidence: 0.88, integrity_status: "basic_checks_passed", integrity_signals: [],
      document_status: "accepted", rejection_reasons: ["user_name_not_visible"],
    }));

    await expect(extractIncomeFromImage(sampleProofImage, { apiKey: "test", fetcher })).resolves.toMatchObject({
      prefill: { amount: 1250, source_type: "bank_transfer" },
      confidence: 0.49,
      warnings: ["user_name_not_visible_low_confidence"],
      document_verification: { status: "accepted", rejection_reasons: ["user_name_not_visible"] },
    });
  });

  it("sends PDF proof files to the income extractor", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      expect(request.contents[0].parts[1].inline_data.mime_type).toBe("application/pdf");
      return modelResponse({
        occurred_on: "2026-07-12", amount: 100, source_type: "bank_transfer", description: null,
        confidence: 0.9, integrity_status: "basic_checks_passed", integrity_signals: [],
        document_status: "accepted", rejection_reasons: [],
      });
    });

    await expect(extractIncomeFromImage(Buffer.from("%PDF-1.7"), { apiKey: "test", mimeType: "application/pdf", fetcher })).resolves.toMatchObject({
      kind: "income", document_verification: { status: "accepted" },
    });
  });

  it("extracts commitment fields and degrades to manual entry on a model failure", async () => {
    const success = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      expect(request.systemInstruction.parts[0].text).toContain('For an electricity bill, set name exactly to "electricity bill".');
      expect(request.generationConfig.responseJsonSchema.properties.name.description).toContain("For an electricity bill, use exactly 'electricity bill'");
      return modelResponse({
        name: "Motorcycle instalment",
        category: "instalment",
        amount: 318.5,
        due_date: "2026-07-25",
        recurring: true,
        confidence: 0.83,
        integrity_status: "basic_checks_passed",
        integrity_signals: [],
        document_status: "accepted",
        rejection_reasons: [],
      });
    });

    await expect(extractCommitmentFromImage(sampleProofImage, { apiKey: "test", fetcher: success })).resolves.toEqual({
      kind: "commitment",
      prefill: {
        name: "Motorcycle instalment",
        category: "instalment",
        amount: 318.5,
        due_date: "2026-07-25",
        recurring: true,
      },
      confidence: 0.83,
      integrity: { status: "basic_checks_passed", signals: [] },
      warnings: [],
      document_verification: { status: "accepted", rejection_reasons: [] },
    });

    await expect(extractCommitmentFromImage(sampleProofImage, {
      apiKey: "test",
      fetcher: vi.fn(async () => { throw new Error("network unavailable"); }),
    })).resolves.toEqual({ kind: "commitment", prefill: {}, confidence: 0, integrity: { status: "unavailable", signals: [] }, warnings: ["manual_entry"], document_verification: { status: "rejected", rejection_reasons: ["document_unreadable"] } });
  });

  it("accepts a statement response that Gemini labels by document_type", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      expect(request.generationConfig.responseJsonSchema).toBeUndefined();
      return modelResponse({
        document_type: "bank_statement",
        statement_period: "01 Jun 2026 - 30 Jun 2026",
        income_credits: [{ date: "12 Jun 2026", amount: "RM 1,000.00" }],
        integrity_status: "needs_review",
        integrity_signals: ["document_labeled_as_demo_or_fictional"],
      });
    });

    await expect(extractBankStatementIncome(sampleProofImage, { apiKey: "test", mimeType: "application/pdf", fetcher })).resolves.toEqual({
      period_start: "2026-06-01",
      period_end: "2026-06-30",
      income_credits: [{ occurred_on: "2026-06-12", amount: 1000 }],
      confidence: 0.75,
      integrity: { status: "needs_review", signals: [] },
      warnings: [],
      document_verification: { status: "accepted", rejection_reasons: [] },
    });
  });

  it("validates a completed commitment payment within the scheduled-date window", async () => {
    const fetcher = vi.fn(async () => modelResponse({
      valid: true,
      payment_date: "2026-06-05",
      amount: 168.4,
      confidence: 0.94,
      reason: "Completed payment to Borneo Energy Utilities is visible.",
      document_status: "accepted",
      rejection_reasons: [],
    }));

    await expect(verifyCommitmentPaymentProof(sampleProofImage, {
      name: "Borneo Energy Utilities",
      dueDate: "2026-06-05",
      scheduledAmount: 168.4,
    }, { apiKey: "test", fetcher })).resolves.toMatchObject({
      valid: true,
      payment_date: "2026-06-05",
      amount: 168.4,
    });
  });

  it("maps confidence below 0.7 to Needs check", () => {
    expect(getProofConfidenceLabel(0.7)).toBe("Strong proof");
    expect(getProofConfidenceLabel(0.69)).toBe("Needs check");
    expect(getProofConfidenceLabel(null)).toBe("Needs check");
  });
});
