import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { appConfig } from "@/config";

export const accessTokenCookie = "rzp_access_token";
export const refreshTokenCookie = "rzp_refresh_token";

function credentials() {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key } = appConfig.env;
  if (!url || !key) throw new Error("Supabase is not configured");
  return { url, key };
}

export function createPublicSupabase(): SupabaseClient {
  const { url, key } = credentials();
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function createAuthenticatedSupabase(accessToken?: string): SupabaseClient {
  const { url, key } = credentials();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  });
}

export async function getServerSupabase(): Promise<SupabaseClient> {
  const token = (await cookies()).get(accessTokenCookie)?.value;
  return createAuthenticatedSupabase(token);
}

export async function requireUser() {
  const store = await cookies();
  let supabase = createAuthenticatedSupabase(store.get(accessTokenCookie)?.value);
  const { data, error } = await supabase.auth.getUser();

  if (!error && data.user) {
    return { supabase, user: data.user };
  }

  // Access tokens expire quickly. Use the httpOnly refresh token to issue a
  // replacement session before treating the request as unauthenticated.
  const refreshToken = store.get(refreshTokenCookie)?.value;
  if (refreshToken) {
    const { data: refreshed, error: refreshError } = await createPublicSupabase()
      .auth.refreshSession({ refresh_token: refreshToken });

    if (!refreshError && refreshed.session && refreshed.user) {
      await saveAuthCookies(refreshed.session);
      supabase = createAuthenticatedSupabase(refreshed.session.access_token);
      return { supabase, user: refreshed.user };
    }
  }

  throw new Error("Unauthenticated");
}

export function createServiceSupabase(): SupabaseClient {
  const url = appConfig.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = appConfig.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service role is not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function saveAuthCookies(session: { access_token: string; refresh_token: string; expires_in?: number }) {
  const store = await cookies();
  const secure = process.env.NODE_ENV === "production";
  store.set(accessTokenCookie, session.access_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: session.expires_in ?? 3600 });
  store.set(refreshTokenCookie, session.refresh_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 14 });
}

export async function clearAuthCookies() {
  const store = await cookies();
  store.delete(accessTokenCookie);
  store.delete(refreshTokenCookie);
}
