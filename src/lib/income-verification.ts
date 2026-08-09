import type { IncomeRecord } from "@/contracts";

type VerificationInput = Pick<
  IncomeRecord,
  "source_type" | "proof_image_path" | "ai_extracted" | "confidence"
>;

/**
 * A confidence value is meaningful only for an AI-read, non-cash proof image.
 * Manual and cash records remain explicitly unverified.
 */
export function normaliseIncomeVerification(input: VerificationInput) {
  if (
    input.source_type === "cash"
    || !input.proof_image_path
    || !input.ai_extracted
    || input.confidence === null
  ) {
    return { ai_extracted: false, confidence: null };
  }

  return { ai_extracted: true, confidence: input.confidence };
}
