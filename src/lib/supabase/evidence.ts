import "server-only";

import type { IncomeRecord } from "@/contracts";
import type { ExtractionOutput } from "@/contracts";
import { normaliseIncomeVerification } from "@/lib/income-verification";
import { appConfig } from "@/config";
import { createServiceSupabase } from "@/lib/supabase/server";

export async function assertOwnedEvidencePath(userId: string, evidencePath: string | null | undefined): Promise<void> {
  if (!evidencePath) return;

  const [folder, fileName, ...extra] = evidencePath.split("/");
  if (folder !== userId || !fileName || extra.length > 0) {
    throw new Error("Proof image does not belong to the current user");
  }

  const service = createServiceSupabase();
  const [{ data: pending }, { data: listed, error }] = await Promise.all([
    service
      .from("pending_evidence")
      .select("evidence_path")
      .eq("user_id", userId)
      .eq("evidence_path", evidencePath)
      .maybeSingle(),
    service.storage.from(appConfig.storage.bucket).list(userId, { limit: 100, search: fileName }),
  ]);

  if (pending?.evidence_path === evidencePath) return;
  if (error || !listed?.some((item) => item.name === fileName)) {
    throw new Error("Proof image was not found");
  }
}

export async function attachPendingEvidence(userId: string, evidencePath: string | null | undefined): Promise<void> {
  if (!evidencePath) return;
  const service = createServiceSupabase();
  const { error } = await service
    .from("pending_evidence")
    .update({ status: "attached" })
    .eq("user_id", userId)
    .eq("evidence_path", evidencePath)
    .eq("status", "pending");
  if (error) throw new Error("Unable to attach the proof image");
}

export async function recordVisionExtraction(
  userId: string,
  evidencePath: string,
  extraction: ExtractionOutput,
): Promise<void> {
  const confidence = extraction.warnings.includes("manual_entry") ? null : extraction.confidence;
  const service = createServiceSupabase();
  const { error } = await service
    .from("pending_evidence")
    .update({
      extraction_kind: extraction.kind,
      extraction_confidence: confidence,
      extraction_completed_at: new Date().toISOString(),
      integrity_status: extraction.integrity.status,
      integrity_signals: extraction.integrity.signals,
      document_verification_status: extraction.document_verification.status,
      document_rejection_reasons: extraction.document_verification.rejection_reasons,
    })
    .eq("user_id", userId)
    .eq("evidence_path", evidencePath);
  if (error) throw new Error("Unable to record the AI extraction result");
}

/** Reject a duplicate only when the user saves a record, never while they upload or review a proof. */
export async function assertEvidenceNotAlreadyAttached(
  userId: string,
  evidencePath: string | null | undefined,
): Promise<void> {
  if (!evidencePath) return;
  const service = createServiceSupabase();
  const { data: evidence, error: evidenceError } = await service
    .from("pending_evidence")
    .select("file_sha256")
    .eq("user_id", userId)
    .eq("evidence_path", evidencePath)
    .maybeSingle();
  if (evidenceError) throw new Error("Unable to check the proof file");
  if (!evidence?.file_sha256) return;

  const { data: savedEvidence, error: savedEvidenceError } = await service
    .from("pending_evidence")
    .select("evidence_path")
    .eq("user_id", userId)
    .eq("file_sha256", evidence.file_sha256)
    .eq("status", "attached")
    .neq("evidence_path", evidencePath)
    .limit(1)
    .maybeSingle();
  if (savedEvidenceError) throw new Error("Unable to check the proof file");
  if (savedEvidence) throw new Error("This proof file was already saved");
}

export async function assertAcceptedEvidenceDocument(
  userId: string,
  kind: "income" | "commitment",
  evidencePath: string | null | undefined,
): Promise<void> {
  if (!evidencePath) return;
  const service = createServiceSupabase();
  const { data, error } = await service
    .from("pending_evidence")
    .select("extraction_kind, document_verification_status, document_rejection_reasons")
    .eq("user_id", userId)
    .eq("evidence_path", evidencePath)
    .maybeSingle();
  if (error) throw new Error("Unable to verify the proof document");
  if (data?.extraction_kind !== kind || data.document_verification_status !== "accepted") {
    const reasons = Array.isArray(data?.document_rejection_reasons) ? data.document_rejection_reasons.join(", ") : "document_not_verified";
    throw new Error(`Proof document rejected: ${reasons}`);
  }
}

export async function incomeEvidenceVerification(
  userId: string,
  sourceType: IncomeRecord["source_type"],
  evidencePath: string | null,
) {
  if (!evidencePath || sourceType === "cash") {
    return {
      ...normaliseIncomeVerification({
      source_type: sourceType,
      proof_image_path: evidencePath,
      ai_extracted: false,
      confidence: null,
      }),
      proof_integrity_status: "not_applicable" as const,
      proof_integrity_signals: [] as const,
    };
  }

  const service = createServiceSupabase();
  const { data, error } = await service
    .from("pending_evidence")
    .select("extraction_kind, extraction_confidence, integrity_status, integrity_signals")
    .eq("user_id", userId)
    .eq("evidence_path", evidencePath)
    .maybeSingle();
  if (error) throw new Error("Unable to look up the proof extraction result");

  const confidence = Number(data?.extraction_confidence);
  const hasAiExtraction = data?.extraction_kind === "income"
    && Number.isFinite(confidence)
    && confidence >= 0
    && confidence <= 1;

  const verification = normaliseIncomeVerification({
    source_type: sourceType,
    proof_image_path: evidencePath,
    ai_extracted: hasAiExtraction,
    confidence: hasAiExtraction ? confidence : null,
  });

  const integrityStatus = data?.integrity_status === "basic_checks_passed"
    || data?.integrity_status === "needs_review"
    || data?.integrity_status === "unavailable"
    ? data.integrity_status
    : "unavailable";
  const integritySignals = Array.isArray(data?.integrity_signals)
    ? data.integrity_signals.filter((signal): signal is "visual_inconsistency" | "synthetic_image_signals" | "missing_transaction_details" =>
      signal === "visual_inconsistency" || signal === "synthetic_image_signals" || signal === "missing_transaction_details",
    )
    : [];

  return {
    ...verification,
    proof_integrity_status: integrityStatus,
    proof_integrity_signals: integritySignals,
  };
}
