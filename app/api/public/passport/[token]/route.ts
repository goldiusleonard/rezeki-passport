import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/http";
import { createPublicSupabase } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const parsedToken = z.string().uuid().parse(token);
    const { data, error } = await createPublicSupabase().rpc("get_public_passport_share", { p_token: parsedToken });
    if (error || !data) return jsonError("This passport link is invalid, revoked, or expired.", 404);
    return jsonOk(data);
  } catch {
    return jsonError("This passport link is invalid.", 404);
  }
}
