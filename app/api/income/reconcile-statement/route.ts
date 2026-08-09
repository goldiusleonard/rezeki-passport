import { z } from "zod";
import { reconcileBankStatement } from "@/agents/bank-statement-reconciliation";
import { appConfig } from "@/config";
import { assertProofBuffer } from "@/lib/images";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

const requestSchema = z.object({
  evidence_path: z.string().min(1).max(500),
  consent_confirmed: z.literal(true),
  consent_policy_version: z.literal("bank-statement-reconciliation-v1"),
});

function mimeTypeFor(path: string, blobType: string) {
  if (["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(blobType)) return blobType;
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

export async function POST(req: Request) {
  let evidencePath: string | undefined;
  let userId: string | undefined;
  let service: ReturnType<typeof createServiceSupabase> | undefined;
  try {
    const input = requestSchema.parse(await parseJson(req));
    const { user } = await requireUser();
    evidencePath = input.evidence_path;
    userId = user.id;
    if (!evidencePath.startsWith(`${user.id}/`)) return jsonError("Statement does not belong to the current user", 403);

    service = createServiceSupabase();
    const { data: blob, error: downloadError } = await service.storage.from(appConfig.storage.bucket).download(evidencePath);
    if (downloadError || !blob) return jsonError("Statement file was not found", 404);
    const buffer = Buffer.from(await blob.arrayBuffer());
    const mimeType = mimeTypeFor(evidencePath, blob.type);
    assertProofBuffer(buffer, mimeType, appConfig.storage.maxUploadBytes);

    const { data: profile } = await service.from("profiles").select("language, name").eq("id", user.id).maybeSingle();
    const lang = profile?.language === "BM" ? "BM" : "EN";
    const { error: consentError } = await service.from("vision_consent_logs").insert({
      user_id: user.id, evidence_path: evidencePath, purpose: "bank_statement_reconciliation", policy_version: input.consent_policy_version,
      consent_text: lang === "BM" ? "Saya bersetuju penyata bank ini dihantar ke Google Gemini untuk mengira jumlah kredit dan membandingkannya dengan rekod pendapatan saya. Fail ini akan dipadam selepas semakan." : "I consent to this bank statement being sent to Google Gemini to total credits and compare them with my income records. This file will be deleted after the check.",
    });
    if (consentError) return jsonError("Unable to record consent", 400);

    const result = await reconcileBankStatement(buffer, mimeType, profile?.name ?? undefined, async (start, end) => {
      const { data, error } = await service!.from("income_records").select("amount").eq("user_id", user.id).gte("occurred_on", start).lte("occurred_on", end);
      if (error) throw new Error("Unable to tally income records");
      return Math.round((data ?? []).reduce((total, record) => total + Number(record.amount), 0) * 100) / 100;
    });
    return jsonOk(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to reconcile bank statement";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  } finally {
    if (service && evidencePath && userId) {
      await service.storage.from(appConfig.storage.bucket).remove([evidencePath]).catch(() => undefined);
      await service.from("pending_evidence").delete().eq("evidence_path", evidencePath).eq("user_id", userId);
    }
  }
}
