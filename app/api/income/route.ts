import { createIncomeSchema } from "@/contracts";
import { appConfig } from "@/config";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import {
  assertOwnedEvidencePath,
  assertAcceptedEvidenceDocument,
  assertEvidenceNotAlreadyAttached,
  attachPendingEvidence,
  incomeEvidenceVerification,
} from "@/lib/supabase/evidence";
import { requireUser } from "@/lib/supabase/server";

function nextMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
}

function isValidMonth(month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const monthNumber = Number(month.slice(5));
  return monthNumber >= 1 && monthNumber <= 12;
}

function normaliseDescription(description: string | undefined): string | null {
  return description?.trim() || null;
}

async function findExactDuplicate(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  userId: string,
  input: {
    occurred_on: string;
    amount: number;
    source_type: string;
    description: string | null;
  },
  excludeIncomeId?: string,
) {
  let query = supabase
    .from("income_records")
    .select("income_id")
    .eq("user_id", userId)
    .eq("occurred_on", input.occurred_on)
    .eq("amount", input.amount)
    .eq("source_type", input.source_type);
  query =
    input.description === null
      ? query.is("description", null)
      : query.eq("description", input.description);
  if (excludeIncomeId) query = query.neq("income_id", excludeIncomeId);
  return query.limit(1).maybeSingle();
}

export async function GET(req: Request) {
  try {
    const { supabase, user } = await requireUser();
    const month = new URL(req.url).searchParams.get("month");
    if (month && !isValidMonth(month))
      return jsonError("month must use YYYY-MM", 400);

    let query = supabase
      .from("income_records")
      .select("*")
      .eq("user_id", user.id)
      .order("occurred_on", { ascending: false });
    if (month)
      query = query
        .gte("occurred_on", `${month}-01`)
        .lt("occurred_on", nextMonth(month));

    const { data, error } = await query;
    if (error) return jsonError(error.message, 400);

    const { data: matchedStatements, error: statementsError } = await supabase
      .from("income_statement_verifications")
      .select("matched_income_ids")
      .eq("user_id", user.id)
      .eq("status", "matched")
      .not("period_start", "is", null)
      .not("period_end", "is", null);
    if (statementsError) return jsonError(statementsError.message, 400);

    const income = await Promise.all(
      (data ?? []).map(async (record) => {
        const statementVerified = (matchedStatements ?? []).some(
          (statement) => statement.matched_income_ids?.includes(record.income_id),
        );
        if (!record.proof_image_path)
          return {
            ...record,
            proof_signed_url: null,
            statement_verified: statementVerified,
          };
        const { data: signed } = await supabase.storage
          .from(appConfig.storage.bucket)
          .createSignedUrl(record.proof_image_path, 60 * 10);
        return {
          ...record,
          proof_signed_url: signed?.signedUrl ?? null,
          statement_verified: statementVerified,
        };
      }),
    );

    return jsonOk({ income });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Unauthenticated",
      401,
    );
  }
}

export async function POST(req: Request) {
  try {
    const input = createIncomeSchema.parse(await parseJson(req));
    const { supabase, user } = await requireUser();
    await assertOwnedEvidencePath(user.id, input.proof_image_path);
    await assertAcceptedEvidenceDocument(
      user.id,
      "income",
      input.proof_image_path,
    );
    await assertEvidenceNotAlreadyAttached(user.id, input.proof_image_path);
    const verification = await incomeEvidenceVerification(
      user.id,
      input.source_type,
      input.proof_image_path,
    );
    if (verification.proof_integrity_status === "needs_review") {
      return jsonError(
        "This proof needs manual review and cannot be submitted",
        422,
      );
    }
    const description = normaliseDescription(input.description);
    const { data: duplicate, error: duplicateError } = await findExactDuplicate(
      supabase,
      user.id,
      {
        occurred_on: input.occurred_on,
        amount: input.amount,
        source_type: input.source_type,
        description,
      },
    );
    if (duplicateError) return jsonError(duplicateError.message, 400);
    if (duplicate)
      return jsonError("This income record was already submitted", 409);

    const { data, error } = await supabase
      .from("income_records")
      .insert({
        ...input,
        description,
        ...verification,
        user_id: user.id,
        possible_duplicate_of: null,
      })
      .select()
      .single();
    if (error) return jsonError(error.message, 400);

    await attachPendingEvidence(user.id, input.proof_image_path);
    return jsonOk(data, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Create failed";
    return jsonError(message, message === "Unauthenticated" ? 401 : message.includes("already saved") ? 409 : 400);
  }
}
