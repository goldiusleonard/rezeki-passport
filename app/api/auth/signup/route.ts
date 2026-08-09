import { z } from "zod";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { createPublicSupabase, saveAuthCookies } from "@/lib/supabase/server";

const schema = z.object({ email: z.string().email(), password: z.string().min(8), name: z.string().min(1).max(120), language: z.enum(["BM", "EN"]).default("BM"), location: z.string().max(120).optional(), work_types: z.array(z.string()).default([]), goal: z.string().optional() });

export async function POST(req: Request) {
  try {
    const input = schema.parse(await parseJson(req));
    const supabase = createPublicSupabase();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          name: input.name,
          language: input.language,
          location: input.location ?? null,
          work_types: input.work_types,
          goal: input.goal ?? null,
        },
      },
    });
    if (error || !data.user) return jsonError(error?.message ?? "Unable to create account", 400);
    if (data.session) await saveAuthCookies(data.session);
    return jsonOk({ user: { id: data.user.id, email: data.user.email }, session: Boolean(data.session) }, 201);
  } catch (error) { return jsonError(error instanceof Error ? error.message : "Signup failed", 400); }
}
