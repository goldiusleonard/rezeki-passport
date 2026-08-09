import { z } from "zod";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { createPublicSupabase, saveAuthCookies } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(await parseJson(req));
    const { data, error } = await createPublicSupabase().auth.signInWithPassword({ email, password });
    if (error || !data.session) return jsonError(error?.message ?? "Invalid email or password", 401);
    await saveAuthCookies(data.session);
    return jsonOk({ user: { id: data.user.id, email: data.user.email } });
  } catch (error) { return jsonError(error instanceof Error ? error.message : "Login failed", 400); }
}
