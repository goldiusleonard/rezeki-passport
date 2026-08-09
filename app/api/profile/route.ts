import { profilePatchSchema } from "@/contracts";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { requireUser } from "@/lib/supabase/server";
export async function GET() { try { const { supabase, user } = await requireUser(); const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single(); if (error) return jsonError(error.message, 404); return jsonOk(data); } catch (error) { return jsonError(error instanceof Error ? error.message : "Unauthenticated", 401); } }
export async function PATCH(req: Request) { try { const patch = profilePatchSchema.parse(await parseJson(req)); const { supabase, user } = await requireUser(); const { data, error } = await supabase.from("profiles").update(patch).eq("id", user.id).select().single(); if (error) return jsonError(error.message, 400); return jsonOk(data); } catch (error) { return jsonError(error instanceof Error ? error.message : "Update failed", 400); } }
