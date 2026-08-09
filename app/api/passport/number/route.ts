import { jsonError, jsonOk } from "@/lib/http";
import { requireUser } from "@/lib/supabase/server";

export async function GET() {
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase.rpc("ensure_rezeki_passport_number");
    if (error || !data) return jsonError(error?.message ?? "Unable to issue passport number", 400);
    return jsonOk({ passport_number: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to issue passport number";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
