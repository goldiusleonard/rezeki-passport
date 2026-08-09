import { incomeRecordSchema } from "@/contracts";
import { jsonError } from "@/lib/http";
import { createPersonalIncomeSummaryPdf } from "@/lib/payslip-pdf";
import { requireUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

function validMonth(value: string | null): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

function nextMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  try {
    const month = new URL(req.url).searchParams.get("month");
    if (!validMonth(month)) return jsonError("month must use YYYY-MM", 400);
    const { supabase, user } = await requireUser();
    const [{ data: profile, error: profileError }, { data: rawIncome, error: incomeError }] = await Promise.all([
      supabase.from("profiles").select("name").eq("id", user.id).single(),
      supabase.from("income_records").select("occurred_on,amount,source_type,description").eq("user_id", user.id).gte("occurred_on", `${month}-01`).lt("occurred_on", nextMonth(month)).order("occurred_on", { ascending: true }),
    ]);
    if (profileError || incomeError || !profile) return jsonError("Unable to prepare income summary", 400);
    const income = incomeRecordSchema.pick({ occurred_on: true, amount: true, source_type: true, description: true }).array().parse(
      (rawIncome ?? []).map((record) => ({
        ...record,
        amount: Number(record.amount),
        description: record.description ?? null,
      })),
    );
    const pdf = await createPersonalIncomeSummaryPdf({ holderName: profile.name, month, income });
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="personal-income-summary-${month}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate income summary";
    return jsonError(message === "Unauthenticated" ? message : "Unable to generate income summary", message === "Unauthenticated" ? 401 : 400);
  }
}
