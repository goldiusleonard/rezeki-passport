import { verifyCommitmentPaymentProof } from "@/agents/vision-extraction";
import { appConfig } from "@/config";
import { VISION_CONSENT_POLICY_VERSION } from "@/config/vision-consent";
import { commitmentOccurrenceSchema, commitmentSchema, recordCommitmentPaymentSchema } from "@/contracts";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { assertProofBuffer } from "@/lib/images";
import { assertOwnedEvidencePath, attachPendingEvidence } from "@/lib/supabase/evidence";
import { rpcRecordVerifiedPayment } from "@/lib/supabase/commitments";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

function proofMimeType(path: string, blobType: string): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" {
  if (["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(blobType)) return blobType as "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
  return path.endsWith(".pdf") ? "application/pdf" : path.endsWith(".png") ? "image/png" : path.endsWith(".webp") ? "image/webp" : "image/jpeg";
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const input = recordCommitmentPaymentSchema.parse(await parseJson(req));
    if (input.consent_policy_version !== VISION_CONSENT_POLICY_VERSION || !input.consent_confirmed) return jsonError("AI analysis consent is required", 403);
    const { supabase, user } = await requireUser();
    await assertOwnedEvidencePath(user.id, input.evidence_path);
    const [{ data: rawCommitment }, { data: rawOccurrence }] = await Promise.all([
      supabase.from("commitments").select("*").eq("commitment_id", id).eq("user_id", user.id).single(),
      supabase.from("commitment_occurrences").select("*").eq("commitment_id", id).eq("user_id", user.id).eq("due_date", input.due_date).single(),
    ]);
    if (!rawCommitment || !rawOccurrence) return jsonError("Scheduled payment not found", 404);
    const commitment = commitmentSchema.parse(rawCommitment);
    const occurrence = commitmentOccurrenceSchema.parse(rawOccurrence);
    if (occurrence.paid_at) return jsonError("This scheduled payment is already recorded", 409);
    const service = createServiceSupabase();
    const [{ data: profile }, { data: file, error: fileError }] = await Promise.all([
      service.from("profiles").select("language, name").eq("id", user.id).maybeSingle(),
      service.storage.from(appConfig.storage.bucket).download(input.evidence_path),
    ]);
    if (fileError || !file) return jsonError("Payment proof was not found", 404);
    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = proofMimeType(input.evidence_path, file.type);
    assertProofBuffer(buffer, mimeType, appConfig.storage.maxUploadBytes);
    const lang = profile?.language === "BM" ? "BM" : "EN";
    const { error: consentError } = await service.from("vision_consent_logs").insert({ user_id: user.id, evidence_path: input.evidence_path, purpose: "commitment_payment_verification", policy_version: VISION_CONSENT_POLICY_VERSION, consent_text: lang === "BM" ? "Saya bersetuju bukti pembayaran ini dihantar ke Google Gemini untuk mengesahkan pembayaran komitmen berjadual." : "I consent to this payment proof being sent to Google Gemini to verify this scheduled commitment payment." });
    if (consentError) return jsonError("Unable to record consent", 400);
    const verification = await verifyCommitmentPaymentProof(buffer, { name: commitment.name, dueDate: occurrence.due_date, scheduledAmount: Number(occurrence.scheduled_amount) }, { mimeType, expectedUserName: profile?.name ?? undefined });
    if (!verification.valid || !verification.payment_date || !verification.amount) return jsonOk({ accepted: false, verification }, 422);
    const paid = commitmentOccurrenceSchema.parse(await rpcRecordVerifiedPayment(supabase, id, input.due_date, verification.amount, verification.payment_date, input.evidence_path, verification.reason));
    await attachPendingEvidence(user.id, input.evidence_path);
    return jsonOk({ accepted: true, occurrence: paid, verification });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to verify payment proof";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
