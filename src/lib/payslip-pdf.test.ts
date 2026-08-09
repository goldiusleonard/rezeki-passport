import { describe, expect, it } from "vitest";
import { createPersonalIncomeSummaryPdf } from "./payslip-pdf";

describe("createPersonalIncomeSummaryPdf", () => {
  it("creates a PDF income summary from the user's recorded income", async () => {
    const pdf = await createPersonalIncomeSummaryPdf({
      holderName: "Goldius Leonard",
      month: "2026-07",
      generatedAt: new Date("2026-07-17T00:00:00Z"),
      income: [{ occurred_on: "2026-07-15", amount: "1250.00", source_type: "gig_platform", description: "E-hailing payout" }],
    });

    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1_000);
  });
});
