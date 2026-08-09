import { clearAuthCookies } from "@/lib/supabase/server";
import { jsonOk } from "@/lib/http";
export async function POST() { await clearAuthCookies(); return jsonOk({ logged_out: true }); }
