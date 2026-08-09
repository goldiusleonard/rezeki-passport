import { ZodError } from "zod";
import { commitmentSchema, updateCommitmentSchema } from "@/contracts";
import { normaliseCommitmentCategory } from "@/lib/commitments";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import {
  assertOwnedEvidencePath,
  attachPendingEvidence,
  removeEvidenceIfUnreferenced,
  rpcDeleteCommitmentProfile,
  rpcUpdateCommitmentProfile,
} from "@/lib/supabase/commitments";
import { assertAcceptedEvidenceDocument, assertEvidenceNotAlreadyAttached } from "@/lib/supabase/evidence";
import { requireUser } from "@/lib/supabase/server";

function requestError(error: unknown, fallback: string) {
  if (error instanceof ZodError) return error.issues[0]?.message ?? fallback;
  return error instanceof Error ? error.message : fallback;
}

function statusForMessage(message: string) {
  if (message === "Unauthenticated" || message === "unauthenticated") return 401;
  if (
    message.includes("stale_commitment") ||
    message.includes("paid_occurrences_block_revision") ||
    message.includes("archived_commitment")
  ) {
    return 409;
  }
  if (message.includes("commitment_not_found")) return 404;
  if (message.includes("already saved")) return 409;
  return 400;
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { supabase, user } = await requireUser();
    const patch = updateCommitmentSchema.parse(await parseJson(req));

    const { data: rawExisting, error: existingError } = await supabase
      .from("commitments")
      .select("*")
      .eq("commitment_id", id)
      .eq("user_id", user.id)
      .single();

    if (existingError || !rawExisting) return jsonError("Commitment not found", 404);
    const existing = commitmentSchema.parse(rawExisting);
    if (patch.proof_image_path !== undefined && patch.proof_image_path !== existing.proof_image_path) {
      await assertOwnedEvidencePath(supabase, user.id, patch.proof_image_path);
      await assertAcceptedEvidenceDocument(user.id, "commitment", patch.proof_image_path);
      await assertEvidenceNotAlreadyAttached(user.id, patch.proof_image_path);
    }

    const updated = commitmentSchema.parse(
      await rpcUpdateCommitmentProfile(supabase, {
        commitment_id: id,
        ...patch,
        ...(patch.category ? { category: normaliseCommitmentCategory(patch.category) } : {}),
        expected_updated_at: patch.expected_updated_at ?? existing.updated_at,
      }),
    );

    if (patch.proof_image_path && patch.proof_image_path !== existing.proof_image_path) {
      await attachPendingEvidence(user.id, patch.proof_image_path);
    }
    if (existing.proof_image_path && existing.proof_image_path !== updated.proof_image_path) {
      await removeEvidenceIfUnreferenced(supabase, user.id, existing.proof_image_path);
    }

    return jsonOk(updated);
  } catch (error) {
    const message = requestError(error, "Unable to update commitment");
    return jsonError(message, statusForMessage(message));
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { supabase, user } = await requireUser();
    const deleted = commitmentSchema.parse(await rpcDeleteCommitmentProfile(supabase, id));
    await removeEvidenceIfUnreferenced(supabase, user.id, deleted.proof_image_path);
    return jsonOk(deleted);
  } catch (error) {
    const message = requestError(error, "Unable to delete commitment");
    return jsonError(message, statusForMessage(message));
  }
}
