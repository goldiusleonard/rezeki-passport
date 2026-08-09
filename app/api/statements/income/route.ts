import { NextResponse } from "next/server";
import { statementFormatSchema } from "@/contracts";
import { jsonError, jsonOk } from "@/lib/http";
import { monthBounds } from "@/lib/commitments";
import {
  assertCompletedMonth,
  assembleMonthlyIncomeStatement,
  isValidYearMonth,
} from "@/lib/income-statement";
import { requireUser } from "@/lib/supabase/server";
import { renderMonthlyIncomeStatementPdf } from "@/pdf/render-income-statement";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const { supabase, user } = await requireUser();
    const url = new URL(req.url);
    const month = url.searchParams.get("month");
    const formatRaw = url.searchParams.get("format") ?? "json";

    if (!month || !isValidYearMonth(month)) {
      return jsonError("month must use YYYY-MM", 400);
    }

    const formatParsed = statementFormatSchema.safeParse(formatRaw);
    if (!formatParsed.success) {
      return jsonError("format must be json or pdf", 400);
    }
    const format = formatParsed.data;

    try {
      assertCompletedMonth(month);
    } catch (error) {
      return jsonError(
        error instanceof Error ? error.message : "Only completed calendar months can be exported",
        400,
      );
    }

    const bounds = monthBounds(month);

    const [profileResult, incomeResult, verificationResult] = await Promise.all([
      supabase.from("profiles").select("name, passport_number").eq("id", user.id).maybeSingle(),
      supabase
        .from("income_records")
        .select("income_id, occurred_on, amount, source_type, description, created_at")
        .eq("user_id", user.id)
        .gte("occurred_on", bounds.start)
        .lt("occurred_on", bounds.endExclusive)
        .order("occurred_on", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("income_statement_verifications")
        .select("matched_income_ids")
        .eq("user_id", user.id)
        .eq("status", "matched"),
    ]);

    if (profileResult.error) {
      console.error("statements.income.profile", { userId: user.id, month });
      return jsonError("Unable to load statement", 500);
    }
    if (incomeResult.error || verificationResult.error) {
      console.error("statements.income.records", { userId: user.id, month });
      return jsonError("Unable to load statement", 500);
    }

    const verifiedIncomeIds = new Set((verificationResult.data ?? []).flatMap((verification) => verification.matched_income_ids ?? []));
    const statement = assembleMonthlyIncomeStatement({
      identity: {
        name: profileResult.data?.name ?? null,
        passportNumber: profileResult.data?.passport_number ?? null,
        email: user.email ?? null,
      },
      month,
      generatedAt: new Date().toISOString(),
      records: (incomeResult.data ?? []).map((record) => ({ ...record, isVerified: verifiedIncomeIds.has(record.income_id) })),
    });

    if (format === "json") {
      return jsonOk({ statement });
    }

    try {
      const buffer = await renderMonthlyIncomeStatementPdf(statement);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="rezeki-income-statement-${month}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    } catch {
      console.error("statements.income.pdf", { userId: user.id, month });
      return jsonError("Unable to generate PDF", 500);
    }
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unauthenticated", 401);
  }
}
