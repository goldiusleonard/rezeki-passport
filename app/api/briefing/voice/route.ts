import { appConfig } from "@/config";
import type { Commitment, IncomeRecord } from "@/contracts";
import { pcmToWav } from "@/lib/audio";
import { malaysiaMonth } from "@/lib/commitments";
import { jsonError } from "@/lib/http";
import { buildMonthlySummary } from "@/lib/summary";
import { requireUser } from "@/lib/supabase/server";

export async function POST() {
  try {
    if (!appConfig.env.GEMINI_API_KEY) return jsonError("Voice briefing is not configured", 503);
    const { supabase, user } = await requireUser();
    const [{ data: profile }, { data: income }, { data: commitments }] = await Promise.all([supabase.from("profiles").select("name, language").eq("id", user.id).single(), supabase.from("income_records").select("*").eq("user_id", user.id), supabase.from("commitments").select("*").eq("user_id", user.id)]);
    const currentMonth = malaysiaMonth();
    const month = buildMonthlySummary(
      (income ?? []) as IncomeRecord[],
      (commitments ?? []) as Commitment[],
      1,
      new Date(`${currentMonth}-15T00:00:00Z`),
    ).months[0];
    const text = `Synthesize speech only. Spoken financial planning summary: Hello ${profile?.name ?? "there"}. This month, you recorded ${month.income_total.toFixed(2)} Malaysian ringgit of income across ${month.income_count} records. Your regular commitment profile totals ${month.commitment_total.toFixed(2)} ringgit per month. After those commitments, your estimated available amount is ${month.net.toFixed(2)} ringgit. This is a planning summary, not financial advice.`;
    const request = { model: "gemini-3.1-flash-tts-preview", input: text, response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: "Kore" }] } };
    let response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": appConfig.env.GEMINI_API_KEY, "Api-Revision": "2026-05-20" }, body: JSON.stringify(request) });
    if (!response.ok) response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": appConfig.env.GEMINI_API_KEY, "Api-Revision": "2026-05-20" }, body: JSON.stringify(request) });
    if (!response.ok) return jsonError("Voice briefing is temporarily unavailable", 502);
    const body = await response.json() as { output_audio?: { data?: string } }; if (!body.output_audio?.data) return jsonError("Voice briefing is temporarily unavailable", 502);
    return new Response(new Uint8Array(pcmToWav(Buffer.from(body.output_audio.data, "base64"))), { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
  } catch { return jsonError("Unable to create voice briefing", 500); }
}
