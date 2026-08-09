import { verifyKycImages } from "@/agents/vision-extraction";
import { appConfig } from "@/config";
import { kycVerificationRequestSchema } from "@/contracts";
import { assertImageBuffer } from "@/lib/images";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

function mime(path: string, type: string): "image/png" | "image/jpeg" | "image/webp" {
  if (type === "image/png" || type === "image/jpeg" || type === "image/webp") return type;
  return path.endsWith(".png") ? "image/png" : path.endsWith(".webp") ? "image/webp" : "image/jpeg";
}

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    const selection = "verification_id,status,document_readable,selfie_present,face_consistent,warnings,created_at";
    const { data: verified, error: verifiedError } = await supabase.from("kyc_verifications").select(selection).eq("user_id", user.id).eq("status", "verified").limit(1).maybeSingle();
    if (verifiedError) throw verifiedError;
    if (verified) return jsonOk({ verification: verified });
    const { data, error } = await supabase.from("kyc_verifications").select(selection).eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return jsonOk({ verification: data });
  } catch (error) { return jsonError(error instanceof Error ? error.message : "Unable to load KYC status", 401); }
}

export async function POST(req: Request) {
  try {
    const input = kycVerificationRequestSchema.parse(await parseJson(req));
    const { user } = await requireUser();
    if (!input.id_image_path.startsWith(`${user.id}/`) || !input.selfie_image_path.startsWith(`${user.id}/`)) return jsonError("Images do not belong to the current user", 403);
    const service = createServiceSupabase();
    const { data: existingVerified, error: existingVerifiedError } = await service
      .from("kyc_verifications")
      .select("verification_id")
      .eq("user_id", user.id)
      .eq("status", "verified")
      .limit(1)
      .maybeSingle();
    if (existingVerifiedError) throw existingVerifiedError;
    if (existingVerified) return jsonError("Identity has already been verified and cannot be submitted again", 409);
    const [idResult, selfieResult, profileResult] = await Promise.all([
      service.storage.from(appConfig.storage.bucket).download(input.id_image_path),
      service.storage.from(appConfig.storage.bucket).download(input.selfie_image_path),
      service.from("profiles").select("language").eq("id", user.id).maybeSingle(),
    ]);
    if (idResult.error || selfieResult.error || !idResult.data || !selfieResult.data) return jsonError("KYC image was not found", 404);
    const idBuffer = Buffer.from(await idResult.data.arrayBuffer()); const selfieBuffer = Buffer.from(await selfieResult.data.arrayBuffer());
    assertImageBuffer(idBuffer, mime(input.id_image_path, idResult.data.type), appConfig.storage.maxUploadBytes);
    assertImageBuffer(selfieBuffer, mime(input.selfie_image_path, selfieResult.data.type), appConfig.storage.maxUploadBytes);
    const consent = profileResult.data?.language === "BM" ? "Saya bersetuju imej kad pengenalan dan swafoto saya dihantar ke Google Gemini untuk semakan kesempurnaan KYC sekali sahaja." : "I consent to my identity document and selfie being sent to Google Gemini for this one-time KYC completeness check.";
    const { error: consentError } = await service.from("vision_consent_logs").insert({ user_id: user.id, evidence_path: input.id_image_path, purpose: "kyc_document_selfie_verification", policy_version: "kyc-v1", consent_text: consent });
    if (consentError) throw consentError;
    const result = await verifyKycImages(idBuffer, selfieBuffer, { mimeType: mime(input.id_image_path, idResult.data.type) });
    const { data, error } = await service.from("kyc_verifications").insert({ user_id: user.id, id_image_path: input.id_image_path, selfie_image_path: input.selfie_image_path, ...result }).select("verification_id,status,document_readable,selfie_present,face_consistent,warnings,created_at").single();
    if (error) throw error;
    await service.from("pending_evidence").update({ status: "attached" }).eq("user_id", user.id).in("evidence_path", [input.id_image_path, input.selfie_image_path]);
    return jsonOk({ verification: data }, 201);
  } catch (error) { const message = error instanceof Error ? error.message : "Unable to verify KYC images"; return jsonError(message === "kyc_already_verified" ? "Identity has already been verified and cannot be submitted again" : message, message === "Unauthenticated" ? 401 : message === "kyc_already_verified" ? 409 : 400); }
}
