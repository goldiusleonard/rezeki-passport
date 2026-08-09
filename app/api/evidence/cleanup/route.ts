import { appConfig } from "@/config";
import { jsonError, jsonOk } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const secret = req.headers.get("x-cron-secret");
  if (!secret || !appConfig.env.CRON_SECRET || secret !== appConfig.env.CRON_SECRET) {
    return jsonError("Unauthorized", 401);
  }

  try {
    const service = createServiceSupabase();
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: rows, error } = await service
      .from("pending_evidence")
      .select("evidence_path,user_id")
      .eq("status", "pending")
      .lt("created_at", cutoff);

    if (error) return jsonError("Unable to list pending evidence", 400);

    let removed = 0;
    for (const row of rows ?? []) {
      const [{ count: incomeCount }, { count: commitmentCount }, { count: kycCount }] = await Promise.all([
        service
          .from("income_records")
          .select("income_id", { count: "exact", head: true })
          .eq("user_id", row.user_id)
          .eq("proof_image_path", row.evidence_path),
        service
          .from("commitments")
          .select("commitment_id", { count: "exact", head: true })
          .eq("user_id", row.user_id)
          .eq("proof_image_path", row.evidence_path),
        service
          .from("kyc_verifications")
          .select("verification_id", { count: "exact", head: true })
          .eq("user_id", row.user_id)
          .or(`id_image_path.eq.${row.evidence_path},selfie_image_path.eq.${row.evidence_path}`),
      ]);

      if ((incomeCount ?? 0) > 0 || (commitmentCount ?? 0) > 0 || (kycCount ?? 0) > 0) {
        await service
          .from("pending_evidence")
          .update({ status: "attached" })
          .eq("evidence_path", row.evidence_path);
        continue;
      }

      await service.storage.from(appConfig.storage.bucket).remove([row.evidence_path]);
      await service.from("pending_evidence").delete().eq("evidence_path", row.evidence_path);
      removed += 1;
    }

    return jsonOk({ removed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Cleanup failed";
    return jsonError(message, 400);
  }
}
