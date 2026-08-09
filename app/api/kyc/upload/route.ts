import { randomUUID } from "crypto";
import { appConfig } from "@/config";
import { jsonError, jsonOk } from "@/lib/http";
import { assertImageBuffer } from "@/lib/images";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

const supportedImageTypes = ["image/png", "image/jpeg", "image/webp"] as const;

export async function POST(req: Request) {
  try {
    const { user } = await requireUser();
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Choose an ID or selfie image to upload", 400);
    if (!supportedImageTypes.includes(file.type as typeof supportedImageTypes[number])) {
      return jsonError("Only PNG, JPEG, and WEBP images are accepted for identity verification", 415);
    }

    const extension = file.name.toLowerCase().match(/\.(png|jpe?g|webp)$/)?.[1];
    if (!extension) return jsonError("Use a PNG, JPG, JPEG, or WEBP image", 415);
    const expectedMime = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
    if (file.type !== expectedMime) return jsonError("The image type does not match its file extension", 415);

    const buffer = Buffer.from(await file.arrayBuffer());
    assertImageBuffer(buffer, file.type, appConfig.storage.maxUploadBytes);
    const evidencePath = `${user.id}/kyc-${randomUUID()}.${extension === "jpeg" ? "jpg" : extension}`;
    const service = createServiceSupabase();
    const { error: storageError } = await service.storage.from(appConfig.storage.bucket)
      .upload(evidencePath, buffer, { contentType: file.type, upsert: false });
    if (storageError) return jsonError(`Unable to store the KYC image: ${storageError.message}`, 400);

    // KYC retries intentionally omit file_sha256 so the same image may be submitted again.
    const { error: evidenceError } = await service.from("pending_evidence").insert({
      evidence_path: evidencePath,
      user_id: user.id,
      status: "pending",
      file_sha256: null,
    });
    if (evidenceError) {
      await service.storage.from(appConfig.storage.bucket).remove([evidencePath]);
      return jsonError("Unable to prepare the KYC image", 400);
    }

    return jsonOk({ evidence_path: evidencePath }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to upload KYC image";
    return jsonError(message === "Unauthenticated" ? message : "Unable to upload KYC image", message === "Unauthenticated" ? 401 : 400);
  }
}
