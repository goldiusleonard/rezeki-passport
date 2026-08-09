import { describe, expect, it } from "vitest";
import { normaliseIncomeVerification } from "./income-verification";

describe("income verification", () => {
  const verifiedProof = {
    source_type: "gig_platform" as const,
    proof_image_path: "user/proof.png",
    ai_extracted: true,
    confidence: 0.86,
  };

  it("retains the confidence from an AI-read proof image", () => {
    expect(normaliseIncomeVerification(verifiedProof)).toEqual({ ai_extracted: true, confidence: 0.86 });
  });

  it("marks cash income as unverified", () => {
    expect(normaliseIncomeVerification({ ...verifiedProof, source_type: "cash" })).toEqual({ ai_extracted: false, confidence: null });
  });

  it("marks manual or unread proof entries as unverified", () => {
    expect(normaliseIncomeVerification({ ...verifiedProof, proof_image_path: null })).toEqual({ ai_extracted: false, confidence: null });
    expect(normaliseIncomeVerification({ ...verifiedProof, ai_extracted: false })).toEqual({ ai_extracted: false, confidence: null });
  });
});
