import { createHash, randomUUID } from "crypto";
import { z } from "zod";
import { appConfig } from "@/config";
import { assertProofBuffer } from "@/lib/images";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { removeEvidenceIfUnreferenced } from "@/lib/supabase/commitments";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

const deleteEvidenceSchema = z.object({ evidence_path: z.string().min(1).max(500) });

export async function POST(req: Request) {
  try {
    const { user } = await requireUser();
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Choose a proof file to upload", 400);
    if (!appConfig.storage.allowedMimeTypes.includes(file.type as never)) {
      return jsonError("Only PNG, JPEG, WEBP, and PDF proof files are accepted", 415);
    }

    const extension = file.name.toLowerCase().match(/\.(png|jpe?g|webp|pdf)$/)?.[1];
    if (!extension) return jsonError("Use a PNG, JPG, JPEG, WEBP, or PDF file", 415);
    const expectedMime = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : extension === "pdf" ? "application/pdf" : "image/jpeg";
    if (file.type !== expectedMime) return jsonError("The image type does not match its file extension", 415);

    const buffer = Buffer.from(await file.arrayBuffer());
    try {
      assertProofBuffer(buffer, file.type, appConfig.storage.maxUploadBytes);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid proof file";
      return jsonError(message, message.includes("10 MB") ? 413 : 415);
    }

    const evidencePath = `${user.id}/${randomUUID()}.${extension === "jpeg" ? "jpg" : extension}`;
    const service = createServiceSupabase();
    const fileSha256 = createHash("sha256").update(buffer).digest("hex");
    const { error } = await service.storage
      .from(appConfig.storage.bucket)
      .upload(evidencePath, buffer, { contentType: file.type, upsert: false });
    if (error) return jsonError(`Unable to store the proof file: ${error.message}`, 400);

    const { error: pendingError } = await service.from("pending_evidence").insert({
      evidence_path: evidencePath,
      user_id: user.id,
      status: "pending",
      file_sha256: fileSha256,
    });
    if (pendingError) {
      await service.storage.from(appConfig.storage.bucket).remove([evidencePath]);
      return jsonError("Unable to store the proof file", 400);
    }

    const { data: signed, error: signedError } = await service.storage
      .from(appConfig.storage.bucket)
      .createSignedUrl(evidencePath, 60 * 10);
    if (signedError) {
      await service.storage.from(appConfig.storage.bucket).remove([evidencePath]);
      await service.from("pending_evidence").delete().eq("evidence_path", evidencePath);
      return jsonError("Unable to prepare the proof file", 400);
    }

    return jsonOk({ evidence_path: evidencePath, signed_url: signed.signedUrl }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";
    return jsonError(
      message === "Unauthenticated" ? message : "Unable to upload proof file",
      message === "Unauthenticated" ? 401 : 400,
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { supabase, user } = await requireUser();
    const { evidence_path: evidencePath } = deleteEvidenceSchema.parse(await parseJson(req));
    if (!evidencePath.startsWith(`${user.id}/`)) {
      return jsonError("Proof image does not belong to the current user", 403);
    }

    const service = createServiceSupabase();
    const { data: pending } = await service
      .from("pending_evidence")
      .select("status")
      .eq("evidence_path", evidencePath)
      .eq("user_id", user.id)
      .maybeSingle();

    if (pending?.status === "pending") {
      const { error } = await service.storage.from(appConfig.storage.bucket).remove([evidencePath]);
      if (error) return jsonError("Unable to remove image", 400);
      await service.from("pending_evidence").delete().eq("evidence_path", evidencePath).eq("user_id", user.id);
      return jsonOk({ removed: true });
    }

    const removed = await removeEvidenceIfUnreferenced(supabase, user.id, evidencePath);
    if (!removed) return jsonError("Proof image is in use or could not be removed", 409);
    return jsonOk({ removed: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed";
    return jsonError(
      message === "Unauthenticated" ? message : "Unable to remove image",
      message === "Unauthenticated" ? 401 : 400,
    );
  }
}
