import { ZodError } from "zod";
import {
  commitmentSchema,
  commitmentOccurrenceSchema,
  createCommitmentSchema,
} from "@/contracts";
import { malaysiaDate, malaysiaMonth, monthlyCommitmentTotal, normaliseCommitmentCategory } from "@/lib/commitments";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import {
  assertOwnedEvidencePath,
  attachPendingEvidence,
  rpcCreateCommitmentProfile,
  rpcEnsureThrough,
} from "@/lib/supabase/commitments";
import { assertAcceptedEvidenceDocument, assertEvidenceNotAlreadyAttached } from "@/lib/supabase/evidence";
import { requireUser } from "@/lib/supabase/server";

function requestError(error: unknown, fallback: string) {
  if (error instanceof ZodError) return error.issues[0]?.message ?? fallback;
  return error instanceof Error ? error.message : fallback;
}

function statusForMessage(message: string) {
  if (message === "Unauthenticated" || message === "unauthenticated") return 401;
  if (message.includes("stale_commitment") || message.includes("paid_occurrences_block_revision")) {
    return 409;
  }
  if (message.includes("materialization limit")) return 400;
  if (message.includes("already saved")) return 409;
  return 400;
}

export async function GET() {
  try {
    const { supabase, user } = await requireUser();
    const { data: rawCommitments, error: commitmentsError } = await supabase
      .from("commitments")
      .select("*")
      .eq("user_id", user.id)
      .is("archived_at", null)
      .order("created_at", { ascending: false });

    if (commitmentsError) return jsonError("Unable to load commitments", 400);
    const commitments = commitmentSchema.array().parse(rawCommitments ?? []);
    const through = malaysiaDate();
    await Promise.all(commitments.map((commitment) => rpcEnsureThrough(supabase, commitment.commitment_id, through)));
    const { data: rawOccurrences, error: occurrencesError } = await supabase
      .from("commitment_occurrences")
      .select("*")
      .eq("user_id", user.id)
      .lte("due_date", through)
      .order("due_date", { ascending: true });
    if (occurrencesError) return jsonError("Unable to load scheduled payments", 400);
    const occurrences = commitmentOccurrenceSchema.array().parse(rawOccurrences ?? []);

    return jsonOk({
      month: malaysiaMonth(),
      commitments,
      occurrences,
      overdue_occurrences: [],
      overdue_next_cursor: null,
      monthly_total: monthlyCommitmentTotal(commitments),
      commitment_count: commitments.length,
    });
  } catch (error) {
    const message = requestError(error, "Unable to load commitments");
    return jsonError(message, statusForMessage(message));
  }
}

export async function POST(req: Request) {
  try {
    const { supabase, user } = await requireUser();
    const input = createCommitmentSchema.parse(await parseJson(req));
    await assertOwnedEvidencePath(supabase, user.id, input.proof_image_path);
    await assertAcceptedEvidenceDocument(user.id, "commitment", input.proof_image_path);
    await assertEvidenceNotAlreadyAttached(user.id, input.proof_image_path);

    const created = rpcCreateCommitmentProfile(supabase, {
      ...input,
      category: normaliseCommitmentCategory(input.category),
    });

    const commitment = commitmentSchema.parse(await created);
    await attachPendingEvidence(user.id, input.proof_image_path);
    return jsonOk(commitment, 201);
  } catch (error) {
    const message = requestError(error, "Unable to add commitment");
    return jsonError(message, statusForMessage(message));
  }
}
