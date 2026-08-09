import { randomUUID } from "crypto";
import { extractBankStatementCommitments } from "@/agents/vision-extraction";
import { appConfig } from "@/config";
import { VISION_CONSENT_POLICY_VERSION } from "@/config/vision-consent";
import { statementVerificationRequestSchema, commitmentSchema } from "@/contracts";
import { monthlyCommitmentTotal } from "@/lib/commitments";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { assertProofBuffer } from "@/lib/images";
import { assertOwnedEvidencePath, attachPendingEvidence } from "@/lib/supabase/evidence";
import { createServiceSupabase, requireUser } from "@/lib/supabase/server";

function proofMimeType(path: string, blobType: string): "image/png" | "image/jpeg" | "image/webp" | "application/pdf" {
  if (blobType === "image/png" || blobType === "image/jpeg" || blobType === "image/webp" || blobType === "application/pdf") return blobType;
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

function daysInclusive(start: string, end: string) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

export async function POST(req: Request) {
  try {
    const input = statementVerificationRequestSchema.parse(await parseJson(req));
    const { supabase, user } = await requireUser();
    if (input.consent_policy_version !== VISION_CONSENT_POLICY_VERSION) return jsonError("AI analysis consent is required", 403);
    if (new Set(input.evidence_paths).size !== input.evidence_paths.length) {
      return jsonError("The same statement file cannot be submitted more than once", 409);
    }
    await Promise.all(input.evidence_paths.map((path) => assertOwnedEvidencePath(user.id, path)));

    const service = createServiceSupabase();
    const [{ data: profile }, { data: rawCommitments, error: commitmentsError }, { data: existingVerifications, error: duplicateError }, ...files] = await Promise.all([
      service.from("profiles").select("language, name").eq("id", user.id).maybeSingle(),
      supabase.from("commitments").select("*").eq("user_id", user.id).is("archived_at", null),
      service.from("commitment_statement_verifications").select("evidence_path").eq("user_id", user.id).in("evidence_path", input.evidence_paths),
      ...input.evidence_paths.map((path) => service.storage.from(appConfig.storage.bucket).download(path)),
    ]);
    if (commitmentsError) return jsonError("Unable to total saved commitments", 400);
    if (duplicateError) return jsonError("Unable to check duplicate statement files", 400);
    if ((existingVerifications?.length ?? 0) > 0) return jsonError("This statement file was already verified", 409);
    if (files.some(({ data, error }) => error || !data)) return jsonError("A bank or e-wallet statement file was not found", 404);

    const lang = profile?.language === "BM" ? "BM" : "EN";
    const consentText = lang === "BM"
      ? "Saya bersetuju penyata bank atau e-dompet ini dihantar ke Google Gemini untuk mengira komitmen tetap bagi semakan ini sahaja."
      : "I consent to these bank or e-wallet statements being sent to Google Gemini to total regular commitments for this verification only.";
    const { error: consentError } = await service.from("vision_consent_logs").insert(input.evidence_paths.map((evidencePath) => ({
      user_id: user.id, evidence_path: evidencePath, purpose: "commitment_statement_reconciliation",
      policy_version: VISION_CONSENT_POLICY_VERSION, consent_text: consentText,
    })));
    if (consentError) return jsonError("Unable to record consent", 400);

    const statements = await Promise.all(files.map(async ({ data: file }, index) => {
      const blob = file!;
      const buffer = Buffer.from(await blob.arrayBuffer());
      const mimeType = proofMimeType(input.evidence_paths[index], blob.type);
      assertProofBuffer(buffer, mimeType, appConfig.storage.maxUploadBytes);
      return extractBankStatementCommitments(buffer, { mimeType, expectedUserName: profile?.name ?? undefined });
    }));
    if (statements.some((statement) => statement.document_verification.status === "rejected")) {
      return jsonOk({
        statements,
        statement_count: statements.length,
        period_start: null,
        period_end: null,
        debited_commitment_total: null,
        debited_commitment_count: 0,
        status: "rejected",
        recorded_commitment_total: null,
        difference: null,
        warnings: [...new Set(statements.flatMap((statement) => statement.warnings))],
      });
    }

    const usablePeriods = statements.filter((statement) => statement.period_start && statement.period_end && statement.period_start <= statement.period_end);
    const hasPeriod = usablePeriods.length === statements.length;
    const periodStart = hasPeriod ? usablePeriods.map((statement) => statement.period_start!).sort()[0] : null;
    const periodEnd = hasPeriod ? usablePeriods.map((statement) => statement.period_end!).sort().at(-1)! : null;
    const periodsMatch = hasPeriod && usablePeriods.every((statement) => statement.period_start === periodStart && statement.period_end === periodEnd);
    const monthlyTotal = monthlyCommitmentTotal(commitmentSchema.array().parse(rawCommitments ?? []));
    const recordedTotal = hasPeriod ? Number((monthlyTotal * daysInclusive(periodStart!, periodEnd!) / 30.4375).toFixed(2)) : null;
    const statementTotal = statements.every((statement) => statement.debited_commitment_total !== null)
      ? statements.reduce((total, statement) => total + statement.debited_commitment_total!, 0)
      : null;
    const needsReview = !hasPeriod || !periodsMatch || statements.some((statement) => statement.warnings.includes("user_name_not_visible_low_confidence") || statement.integrity.status === "needs_review");
    const difference = statementTotal === null || recordedTotal === null ? null : Number((recordedTotal - statementTotal).toFixed(2));
    const status = needsReview || difference === null ? "needs_review" : Math.abs(difference) <= 0.01 ? "matched" : "mismatch";
    const warnings = [...new Set([...statements.flatMap((statement) => statement.warnings), ...(hasPeriod ? [] : ["statement_period_unavailable"]), ...(periodsMatch ? [] : ["statement_periods_differ"])])];
    const verificationGroupId = randomUUID();
    const { error: saveError } = await service.from("commitment_statement_verifications").insert(statements.map((statement, index) => ({
      user_id: user.id, evidence_path: input.evidence_paths[index], verification_group_id: verificationGroupId,
      period_start: statement.period_start, period_end: statement.period_end,
      statement_commitment_total: statement.debited_commitment_total, recorded_commitment_total: recordedTotal ?? 0,
      difference, status, confidence: statement.confidence, warnings,
    })));
    if (saveError) {
      if (saveError.code === "23505") return jsonError("This statement file was already verified", 409);
      return jsonError("Unable to save commitment statement verification", 400);
    }
    await Promise.all(input.evidence_paths.map((path) => attachPendingEvidence(user.id, path)));

    return jsonOk({ statements, statement_count: statements.length, period_start: periodStart, period_end: periodEnd, debited_commitment_total: statementTotal, debited_commitment_count: statements.reduce((count, statement) => count + statement.debited_commitment_count, 0), status, recorded_commitment_total: recordedTotal, difference, warnings });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to verify bank statement";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
