import { z } from "zod";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { buildMonthlySummary } from "@/lib/summary";
import { malaysiaMonth, monthBounds, shiftMonth } from "@/lib/commitments";
import { requireUser } from "@/lib/supabase/server";

const inputSchema = z.object({
  includeIncome: z.boolean().default(true),
  includeBreakdown: z.boolean().default(true),
  includeCommitments: z.boolean().default(true),
  includeProofCoverage: z.boolean().default(false),
  expiresInDays: z.number().int().min(1).max(90).default(14),
});

export async function POST(request: Request) {
  try {
    const input = inputSchema.parse(await parseJson(request));
    const { supabase, user } = await requireUser();
    const currentMonth = malaysiaMonth();
    const firstMonth = shiftMonth(currentMonth, -2);
    const { start } = monthBounds(firstMonth);
    const { endExclusive } = monthBounds(currentMonth);

    const [{ data: profile, error: profileError }, { data: income, error: incomeError }, { data: commitments, error: commitmentsError }, { data: kyc, error: kycError }] = await Promise.all([
      supabase.from("profiles").select("name, work_types, passport_number").eq("id", user.id).single(),
      supabase.from("income_records").select("*").eq("user_id", user.id).gte("occurred_on", start).lt("occurred_on", endExclusive),
      supabase.from("commitments").select("*").eq("user_id", user.id),
      supabase.from("kyc_verifications").select("status").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (profileError || incomeError || commitmentsError || kycError || !profile) return jsonError("Unable to prepare passport", 400);

    const summary = buildMonthlySummary(income ?? [], commitments ?? [], 3, new Date(`${currentMonth}-15T00:00:00Z`));
    const activeSources = [...new Set((income ?? []).map((item) => String(item.source_type)))];
    const payload = {
      version: 1,
      holder: { name: profile.name, passportNumber: profile.passport_number, workTypes: profile.work_types ?? [], kycStatus: kyc?.status === "verified" ? "verified" : "not_verified" },
      period: { from: firstMonth, to: currentMonth },
      metrics: {
        ...(input.includeIncome ? { averageMonthlyIncome: summary.totals.avg_monthly_income, monthsWithRecords: summary.totals.months_with_records } : {}),
        ...(input.includeBreakdown ? { sources: activeSources } : {}),
        ...(input.includeProofCoverage ? { proofCoverage: summary.totals.proof_coverage } : {}),
        ...(input.includeCommitments ? { monthlyCommitments: summary.months.map((month) => ({ month: month.month, total: month.commitment_total, commitmentCount: month.commitment_count })) } : {}),
      },
      disclaimer: "This is a user-authorised income evidence summary, not a credit score or loan approval.",
      issuedAt: new Date().toISOString(),
    };
    const expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString();
    const { data: share, error } = await supabase.from("passport_shares")
      .insert({ owner_id: user.id, payload, expires_at: expiresAt }).select("token, expires_at").single();
    if (error || !share) return jsonError(error?.message ?? "Unable to create share link", 400);

    const url = new URL(`/share/${share.token}`, request.url).toString();
    return jsonOk({ token: share.token, url, expiresAt: share.expires_at }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create share link";
    return jsonError(message === "Unauthenticated" ? message : "Unable to create share link", message === "Unauthenticated" ? 401 : 400);
  }
}
