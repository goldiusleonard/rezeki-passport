import {
  commitmentSchema,
  incomeRecordSchema,
} from "@/contracts";
import {
  malaysiaMonth,
  monthBounds,
  shiftMonth,
} from "@/lib/commitments";
import { jsonError, jsonOk } from "@/lib/http";
import { buildMonthlySummary } from "@/lib/summary";
import { rpcEnsureThrough } from "@/lib/supabase/commitments";
import { requireUser } from "@/lib/supabase/server";

export async function GET(req: Request) {
  try {
    const raw = Number(new URL(req.url).searchParams.get("months") ?? 6);
    const months = Number.isInteger(raw) && raw >= 1 && raw <= 24 ? raw : 6;
    const currentMonth = malaysiaMonth();
    const firstMonth = shiftMonth(currentMonth, -(months - 1));
    const rangeStart = monthBounds(firstMonth).start;
    const rangeEnd = monthBounds(currentMonth).endExclusive;
    const { supabase, user } = await requireUser();

    const [
      { data: rawIncome, error: incomeError },
      { data: rawCommitments, error: commitmentsError },
      { count: incomeRecordCount, error: incomeRecordCountError },
      { data: matchedStatements, error: statementsError },
    ] =
      await Promise.all([
        supabase
          .from("income_records")
          .select("*")
          .eq("user_id", user.id)
          .gte("occurred_on", rangeStart)
          .lt("occurred_on", rangeEnd),
        supabase.from("commitments").select("*").eq("user_id", user.id),
        supabase
          .from("income_records")
          .select("income_id", { count: "exact", head: true })
          .eq("user_id", user.id),
        supabase
          .from("income_statement_verifications")
          .select("matched_income_ids")
          .eq("user_id", user.id)
          .eq("status", "matched")
          .not("period_start", "is", null)
          .not("period_end", "is", null),
      ]);

    if (incomeError || commitmentsError || incomeRecordCountError || statementsError) return jsonError("Unable to prepare monthly summary", 400);
    const income = incomeRecordSchema.array().parse(rawIncome ?? []);
    const commitments = commitmentSchema.array().parse(rawCommitments ?? []);
    await Promise.all(commitments.filter((commitment) => !commitment.archived_at).map((commitment) => rpcEnsureThrough(supabase, commitment.commitment_id, monthBounds(currentMonth).endInclusive)));
    const { data: occurrences, error: occurrencesError } = await supabase
      .from("commitment_occurrences")
      .select("due_date, paid_at")
      .eq("user_id", user.id)
      .gte("due_date", rangeStart)
      .lt("due_date", rangeEnd);
    if (occurrencesError) return jsonError("Unable to load scheduled payments", 400);
    const anchor = new Date(`${currentMonth}-15T00:00:00Z`);
    const baseSummary = buildMonthlySummary(income, commitments, months, anchor);
    const isStatementVerified = (incomeId: string) => (matchedStatements ?? []).some(
      (statement) => statement.matched_income_ids?.includes(incomeId),
    );
    const summary = {
      ...baseSummary,
      months: baseSummary.months.map((row) => {
        const records = income.filter((record) => record.occurred_on.slice(0, 7) === row.month);
        const verified = records.filter((record) => isStatementVerified(record.income_id));
        const verifiedIncomeTotal = verified.reduce((total, record) => total + Number(record.amount), 0);
        const scheduled = (occurrences ?? []).filter((occurrence) => occurrence.due_date.slice(0, 7) === row.month);
        const paid = scheduled.filter((occurrence) => occurrence.paid_at);
        return {
          ...row,
          verified_income_total: verifiedIncomeTotal,
          verified_income_count: verified.length,
          unverified_income_total: row.income_total - verifiedIncomeTotal,
          unverified_income_count: records.length - verified.length,
          scheduled_commitment_count: scheduled.length,
          paid_commitment_count: paid.length,
          commitment_paid_rate: scheduled.length ? paid.length / scheduled.length : null,
        };
      }),
    };
    return jsonOk({
      ...summary,
      has_income_records: (incomeRecordCount ?? 0) > 0,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load summary";
    return jsonError(message === "Unauthenticated" ? message : "Unable to load summary", message === "Unauthenticated" ? 401 : 400);
  }
}
