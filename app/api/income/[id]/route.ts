import { patchIncomeSchema } from "@/contracts";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import {
  assertOwnedEvidencePath,
  assertAcceptedEvidenceDocument,
  assertEvidenceNotAlreadyAttached,
  attachPendingEvidence,
  incomeEvidenceVerification,
} from "@/lib/supabase/evidence";
import { removeEvidenceIfUnreferenced } from "@/lib/supabase/commitments";
import { requireUser } from "@/lib/supabase/server";

function normaliseDescription(description: string | null | undefined): string | null {
  return description?.trim() || null;
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const patch = patchIncomeSchema.parse(await parseJson(req));
    const editablePatch = { ...patch };
    if (Object.keys(editablePatch).length === 0) return jsonError("No editable income fields were supplied", 400);

    const { supabase, user } = await requireUser();
    const { data: existing, error: existingError } = await supabase
      .from("income_records")
      .select("occurred_on, amount, source_type, description, proof_image_path")
      .eq("income_id", id)
      .eq("user_id", user.id)
      .single();
    if (existingError || !existing) return jsonError("Income record was not found", 404);

    const sourceType = editablePatch.source_type ?? existing.source_type;
    const proofImagePath = Object.hasOwn(editablePatch, "proof_image_path")
      ? editablePatch.proof_image_path ?? null
      : existing.proof_image_path;
    await assertOwnedEvidencePath(user.id, proofImagePath);
    await assertAcceptedEvidenceDocument(user.id, "income", proofImagePath);
    await assertEvidenceNotAlreadyAttached(user.id, proofImagePath);
    const verification = await incomeEvidenceVerification(user.id, sourceType, proofImagePath);
    if (verification.proof_integrity_status === "needs_review") {
      return jsonError("This proof needs manual review and cannot be submitted", 422);
    }
    const occurredOn = editablePatch.occurred_on ?? existing.occurred_on;
    const amount = editablePatch.amount ?? existing.amount;
    const description = normaliseDescription(
      Object.hasOwn(editablePatch, "description") ? editablePatch.description : existing.description,
    );
    let duplicateQuery = supabase
      .from("income_records")
      .select("income_id")
      .eq("user_id", user.id)
      .eq("occurred_on", occurredOn)
      .eq("amount", amount)
      .eq("source_type", sourceType)
      .neq("income_id", id);
    duplicateQuery = description === null
      ? duplicateQuery.is("description", null)
      : duplicateQuery.eq("description", description);
    const { data: duplicate, error: duplicateError } = await duplicateQuery.limit(1).maybeSingle();
    if (duplicateError) return jsonError(duplicateError.message, 400);
    if (duplicate) return jsonError("This income record was already submitted", 409);

    const { data, error } = await supabase
      .from("income_records")
      .update({ ...editablePatch, description, ...verification })
      .eq("income_id", id)
      .eq("user_id", user.id)
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    await attachPendingEvidence(user.id, proofImagePath);
    return jsonOk(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Update failed";
    return jsonError(message, message === "Unauthenticated" ? 401 : message.includes("already saved") ? 409 : 400);
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { supabase, user } = await requireUser();
    const { data: existing, error: existingError } = await supabase
      .from("income_records")
      .select("proof_image_path")
      .eq("income_id", id)
      .eq("user_id", user.id)
      .single();
    if (existingError || !existing) return jsonError("Income record was not found", 404);

    const { data: verification, error: verificationError } = await supabase
      .from("income_statement_verifications")
      .select("verification_id")
      .eq("user_id", user.id)
      .contains("matched_income_ids", [id])
      .limit(1)
      .maybeSingle();
    if (verificationError) return jsonError("Unable to check income verification", 400);
    if (verification) return jsonError("Statement-verified income records cannot be deleted", 409);

    const { error } = await supabase
      .from("income_records")
      .delete()
      .eq("income_id", id)
      .eq("user_id", user.id);
    if (error) return jsonError(error.message, 400);

    await removeEvidenceIfUnreferenced(supabase, user.id, existing.proof_image_path);
    return jsonOk({ deleted: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
