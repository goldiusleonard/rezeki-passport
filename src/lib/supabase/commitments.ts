import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { appConfig } from "@/config";
import { createServiceSupabase } from "@/lib/supabase/server";

function rpcErrorMessage(error: { message?: string } | null, fallback: string) {
  return error?.message?.trim() || fallback;
}

export async function assertOwnedEvidencePath(
  supabase: SupabaseClient,
  userId: string,
  evidencePath: string | null | undefined,
): Promise<void> {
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

export async function attachPendingEvidence(userId: string, evidencePath: string | null | undefined) {
  if (!evidencePath) return;
  const service = createServiceSupabase();
  await service
    .from("pending_evidence")
    .update({ status: "attached" })
    .eq("user_id", userId)
    .eq("evidence_path", evidencePath)
    .eq("status", "pending");
}

export async function rpcCreateCommitment(supabase: SupabaseClient, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc("create_commitment", { p: payload });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to add commitment"));
  return data;
}

export async function rpcCreateCommitmentProfile(supabase: SupabaseClient, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc("create_commitment_profile", { p: payload });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to add commitment"));
  return data;
}

export async function rpcUpdateCommitmentProfile(supabase: SupabaseClient, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc("update_commitment_profile", { p: payload });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to update commitment"));
  return data;
}

export async function rpcDeleteCommitmentProfile(supabase: SupabaseClient, commitmentId: string) {
  const { data, error } = await supabase.rpc("delete_commitment_profile", { p_commitment_id: commitmentId });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to delete commitment"));
  return data;
}

export async function rpcUpdateCommitmentSchedule(
  supabase: SupabaseClient,
  payload: Record<string, unknown>,
) {
  const { data, error } = await supabase.rpc("update_commitment_schedule", { p: payload });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to update commitment"));
  return data;
}

export async function rpcArchiveCommitment(supabase: SupabaseClient, commitmentId: string) {
  const { data, error } = await supabase.rpc("archive_commitment", { p_commitment_id: commitmentId });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to archive commitment"));
  return data;
}

export async function rpcMarkPaid(
  supabase: SupabaseClient,
  commitmentId: string,
  dueDate: string,
  actualAmount?: number,
) {
  const { data, error } = await supabase.rpc("mark_occurrence_paid", {
    p_commitment_id: commitmentId,
    p_due_date: dueDate,
    p_actual_amount: actualAmount ?? null,
  });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to mark payment as paid"));
  return data;
}

export async function rpcRecordVerifiedPayment(
  supabase: SupabaseClient,
  commitmentId: string,
  dueDate: string,
  actualAmount: number,
  paymentDate: string,
  proofPath: string,
  verificationReason: string,
) {
  const { data, error } = await supabase.rpc("record_verified_occurrence_payment", {
    p_commitment_id: commitmentId,
    p_due_date: dueDate,
    p_actual_amount: actualAmount,
    p_payment_date: paymentDate,
    p_proof_path: proofPath,
    p_verification_reason: verificationReason,
  });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to record verified payment"));
  return data;
}

export async function rpcUndoPaid(supabase: SupabaseClient, commitmentId: string, dueDate: string) {
  const { data, error } = await supabase.rpc("undo_occurrence_payment", {
    p_commitment_id: commitmentId,
    p_due_date: dueDate,
  });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to undo payment"));
  return data;
}

export async function rpcEnsureThrough(
  supabase: SupabaseClient,
  commitmentId: string,
  throughDate: string,
) {
  const { error } = await supabase.rpc("ensure_occurrences_through", {
    p_commitment_id: commitmentId,
    p_through: throughDate,
  });
  if (error) throw new Error(rpcErrorMessage(error, "Unable to prepare commitment schedule"));
}

export async function removeEvidenceIfUnreferenced(
  _supabase: SupabaseClient,
  userId: string,
  evidencePath: string | null | undefined,
): Promise<boolean> {
  if (!evidencePath || !evidencePath.startsWith(`${userId}/`)) return false;

  const service = createServiceSupabase();
  const [{ count: incomeCount, error: incomeError }, { count: commitmentCount, error: commitmentError }] =
    await Promise.all([
      service
        .from("income_records")
        .select("income_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("proof_image_path", evidencePath),
      service
        .from("commitments")
        .select("commitment_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("proof_image_path", evidencePath),
    ]);

  if (incomeError || commitmentError || (incomeCount ?? 0) > 0 || (commitmentCount ?? 0) > 0) {
    return false;
  }

  const { error } = await service.storage.from(appConfig.storage.bucket).remove([evidencePath]);
  if (error) return false;
  await service.from("pending_evidence").delete().eq("evidence_path", evidencePath).eq("user_id", userId);
  return true;
}
