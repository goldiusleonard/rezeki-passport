import { appConfig } from "@/config";
import { jsonError, jsonOk } from "@/lib/http";
import { requireUser } from "@/lib/supabase/server";

/** Deletes financial records and proof images while preserving the user's account profile. */
export async function DELETE() {
  try {
    const { supabase, user } = await requireUser();
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, name, language, location, work_types, goal")
      .eq("id", user.id)
      .single();
    if (profileError || !profile) return jsonError("Unable to find your profile", 404);

    const { data: objects, error: listError } = await supabase.storage.from(appConfig.storage.bucket).list(user.id, { limit: 1000 });
    if (listError) return jsonError(listError.message, 400);
    const paths = (objects ?? []).filter((item) => item.name).map((item) => `${user.id}/${item.name}`);
    if (paths.length) {
      const { error } = await supabase.storage.from(appConfig.storage.bucket).remove(paths);
      if (error) return jsonError(error.message, 400);
    }
    const { error } = await supabase.from("profiles").delete().eq("id", user.id);
    if (error) return jsonError(error.message, 400);
    const { error: restoreError } = await supabase.from("profiles").insert(profile);
    if (restoreError) return jsonError("Your financial data was deleted, but your profile could not be restored. Please contact support.", 500);

    return jsonOk({ deleted: true, removed: ["income_records", "commitments", "kyc_verifications", "passport_shares", "evidence"] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Deletion failed";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
