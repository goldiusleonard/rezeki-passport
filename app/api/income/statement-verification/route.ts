import { extractBankStatementIncome } from "@/agents/vision-extraction";
import { randomUUID } from "crypto";
import { appConfig } from "@/config";
import { VISION_CONSENT_POLICY_VERSION, visionConsentText } from "@/config/vision-consent";
import { statementVerificationRequestSchema } from "@/contracts";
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

export async function POST(req: Request) {
  try {
    const input = statementVerificationRequestSchema.parse(await parseJson(req));
    const { supabase, user } = await requireUser();
    if (input.consent_policy_version !== VISION_CONSENT_POLICY_VERSION) return jsonError("AI analysis consent is required", 403);
    await Promise.all(input.evidence_paths.map((path) => assertOwnedEvidencePath(user.id, path)));

    const service = createServiceSupabase();
    const [{ data: profile }, ...files] = await Promise.all([
      service.from("profiles").select("language, name").eq("id", user.id).maybeSingle(),
      ...input.evidence_paths.map((path) => service.storage.from(appConfig.storage.bucket).download(path)),
    ]);
    if (files.some(({ data, error }) => error || !data)) return jsonError("A bank or e-wallet statement file was not found", 404);

    const lang = profile?.language === "BM" ? "BM" : "EN";
    const { error: consentError } = await service.from("vision_consent_logs").insert(input.evidence_paths.map((evidencePath) => ({
      user_id: user.id, evidence_path: evidencePath, purpose: "income_statement_reconciliation",
      policy_version: VISION_CONSENT_POLICY_VERSION, consent_text: visionConsentText(lang),
    })));
    if (consentError) return jsonError("Unable to record consent", 400);

    const statements = await Promise.all(files.map(async ({ data: file }, index) => {
      const blob = file!;
      const buffer = Buffer.from(await blob.arrayBuffer());
      const mimeType = proofMimeType(input.evidence_paths[index], blob.type);
      assertProofBuffer(buffer, mimeType, appConfig.storage.maxUploadBytes);
      return extractBankStatementIncome(buffer, { mimeType, expectedUserName: profile?.name ?? undefined });
    }));
    if (statements.some((statement) => statement.document_verification.status === "rejected")) {
      return jsonOk({
        statements,
        statement_count: statements.length,
        period_start: null,
        period_end: null,
        matched_income_count: 0,
        unmatched_income_count: 0,
        credited_income_total: null,
        recorded_income_total: null,
        status: "rejected",
        difference: null,
        warnings: [...new Set(statements.flatMap((statement) => statement.warnings))],
      });
    }

    const usablePeriods = statements.filter((statement) => statement.period_start && statement.period_end && statement.period_start <= statement.period_end);
    const hasPeriod = usablePeriods.length === statements.length;
    const periodStart = hasPeriod ? usablePeriods.map((statement) => statement.period_start!).sort()[0] : null;
    const periodEnd = hasPeriod ? usablePeriods.map((statement) => statement.period_end!).sort().at(-1)! : null;
    const periodsMatch = hasPeriod && usablePeriods.every((statement) => statement.period_start === periodStart && statement.period_end === periodEnd);
    let records: Array<{ income_id: string; occurred_on: string; amount: number | string }> = [];
    if (hasPeriod) {
      const { data, error } = await supabase
        .from("income_records")
        .select("income_id,occurred_on,amount")
        .eq("user_id", user.id)
        .gte("occurred_on", periodStart!)
        .lte("occurred_on", periodEnd!);
      if (error) return jsonError("Unable to load saved income", 400);
      records = (data ?? []).filter((record) => usablePeriods.some((period) => record.occurred_on >= period.period_start! && record.occurred_on <= period.period_end!));
    }
    const { data: previousMatches, error: previousMatchesError } = await service
      .from("income_statement_verifications")
      .select("matched_income_ids")
      .eq("user_id", user.id);
    if (previousMatchesError) return jsonError("Unable to check verified income", 400);
    const alreadyVerified = new Set((previousMatches ?? []).flatMap((row) => row.matched_income_ids ?? []));
    const available = records.filter((record) => !alreadyVerified.has(record.income_id));
    const matchedIncomeIds: string[] = [];
    let unmatchedCredits = 0;
    for (const credit of statements.flatMap((statement) => statement.income_credits)) {
      const index = available.findIndex((record) => record.occurred_on === credit.occurred_on && Number(record.amount) === credit.amount);
      if (index < 0) unmatchedCredits += 1;
      else matchedIncomeIds.push(available.splice(index, 1)[0].income_id);
    }
    const needsReview = !hasPeriod || !periodsMatch || statements.some((statement) => statement.warnings.includes("user_name_not_visible_low_confidence") || statement.income_credits.length === 0);
    const status = needsReview ? "needs_review" : matchedIncomeIds.length > 0 && available.length === 0 && unmatchedCredits === 0 ? "matched" : "mismatch";
    const warnings = [...new Set([...statements.flatMap((statement) => statement.warnings), ...(hasPeriod ? [] : ["statement_period_unavailable"]), ...(periodsMatch ? [] : ["statement_periods_differ"])])];
    const verificationGroupId = randomUUID();
    const { error: saveError } = await service.from("income_statement_verifications").insert(statements.map((statement, index) => ({
      user_id: user.id, evidence_path: input.evidence_paths[index], verification_group_id: verificationGroupId,
      period_start: statement.period_start, period_end: statement.period_end,
      statement_income_total: null, recorded_income_total: 0, difference: null, status, confidence: statement.confidence, warnings,
      matched_income_ids: matchedIncomeIds,
    })));
    if (saveError) return jsonError("Unable to save bank statement verification", 400);
    await Promise.all(input.evidence_paths.map((path) => attachPendingEvidence(user.id, path)));

    return jsonOk({ statements, statement_count: statements.length, period_start: periodStart, period_end: periodEnd, status, matched_income_count: matchedIncomeIds.length, unmatched_income_count: available.length + unmatchedCredits, credited_income_total: null, recorded_income_total: null, difference: null, warnings });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to verify bank statement";
    return jsonError(message, message === "Unauthenticated" ? 401 : 400);
  }
}
