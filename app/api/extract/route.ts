import {
  extractCommitmentFromImage,
  extractIncomeFromImage,
  manualExtraction,
} from "@/agents/vision-extraction";
import { appConfig } from "@/config";
import { VISION_CONSENT_POLICY_VERSION, visionConsentText } from "@/config/vision-consent";
import { extractRequestSchema } from "@/contracts";
import { assertProofBuffer } from "@/lib/images";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { recordVisionExtraction } from "@/lib/supabase/evidence";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

function proofMimeType(path: string, blobType: string): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" {
  if (blobType === "image/png" || blobType === "image/jpeg" || blobType === "image/webp" || blobType === "application/pdf") return blobType;
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

export async function POST(req: Request) {
  try {
    const input = extractRequestSchema.parse(await parseJson(req));
    const { user } = await requireUser();

    if (input.consent_policy_version !== VISION_CONSENT_POLICY_VERSION || input.consent_confirmed !== true) {
      return jsonError("AI analysis consent is required", 403);
    }

    if (!input.evidence_path.startsWith(`${user.id}/`)) {
      return jsonError("Evidence does not belong to current user", 403);
    }

    const service = createServiceSupabase();
    const { data: image, error } = await service.storage
      .from(appConfig.storage.bucket)
      .download(input.evidence_path);

    if (error || !image) return jsonError("Evidence file was not found", 404);

    const buffer = Buffer.from(await image.arrayBuffer());
    const mimeType = proofMimeType(input.evidence_path, image.type);
    try {
      assertProofBuffer(buffer, mimeType, appConfig.storage.maxUploadBytes);
    } catch (validationError) {
      return jsonError(
        validationError instanceof Error ? validationError.message : "Invalid image",
        415,
      );
    }

    const { data: profile } = await service
      .from("profiles")
      .select("language, name")
      .eq("id", user.id)
      .maybeSingle();
    const lang = profile?.language === "BM" ? "BM" : "EN";

    const { error: consentError } = await service.from("vision_consent_logs").insert({
      user_id: user.id,
      evidence_path: input.evidence_path,
      purpose: input.kind === "income" ? "vision_extraction_income" : "vision_extraction_commitment",
      policy_version: VISION_CONSENT_POLICY_VERSION,
      consent_text: visionConsentText(lang),
    });
    if (consentError) return jsonError("Unable to record consent", 400);

    const extraction = !appConfig.env.enableVisionLlm
      ? manualExtraction(input.kind)
      : input.kind === "income"
        ? await extractIncomeFromImage(buffer, { mimeType, expectedUserName: profile?.name ?? undefined })
        : await extractCommitmentFromImage(buffer, { mimeType, expectedUserName: profile?.name ?? undefined });
    await recordVisionExtraction(user.id, input.evidence_path, extraction);
    return jsonOk(extraction);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Extraction failed";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
