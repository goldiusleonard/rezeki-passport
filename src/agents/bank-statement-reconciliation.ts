import { z } from "zod";
import { appConfig } from "@/config";

const GEMINI_GENERATE_CONTENT_URL = "https://generativelanguage.googleapis.com/v1beta/models";

const statementResultSchema = z.object({
  document_status: z.enum(["accepted", "rejected"]),
  period_start: z.string().date().nullable(),
  period_end: z.string().date().nullable(),
  incoming_total: z.number().nonnegative().nullable(),
  confidence: z.number().min(0).max(1),
  warnings: z.array(z.string()).max(6),
});

export type BankStatementReconciliationExtraction = z.infer<typeof statementResultSchema>;

export type StatementReconciliation = BankStatementReconciliationExtraction & {
  ledger_total: number;
  difference: number;
  status: "matched" | "difference_found" | "needs_review";
};

function outputText(response: unknown): string {
  if (!response || typeof response !== "object" || !("candidates" in response) || !Array.isArray(response.candidates)) throw new Error("Gemini response did not contain candidates");
  for (const candidate of response.candidates) {
    if (!candidate || typeof candidate !== "object" || !("content" in candidate) || !candidate.content || typeof candidate.content !== "object" || !("parts" in candidate.content) || !Array.isArray(candidate.content.parts)) continue;
    for (const part of candidate.content.parts) {
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
    }
  }
  throw new Error("Gemini response did not contain text");
}

const prompt = `Review this Malaysian bank statement only to reconcile a user's already-recorded income. Accept only a readable bank statement. Confirm that the visible account holder matches the expected user's full name; if no name is visible, reject it. Extract the inclusive statement period and sum only incoming credit transactions shown within that period. Never include opening or closing balances, running balances, transfers out, reversals, fees, or debit transactions. Return the aggregate total only: do not return transaction descriptions, account numbers, card numbers, reference numbers, or any other sensitive data. Use MYR figures and return JSON only.`;

export async function reconcileBankStatement(
  file: Buffer,
  mimeType: string,
  expectedUserName: string | undefined,
  ledgerTotalForPeriod: (start: string, end: string) => Promise<number>,
): Promise<StatementReconciliation> {
  const apiKey = appConfig.env.GEMINI_API_KEY;
  if (!apiKey || !appConfig.env.enableVisionLlm) throw new Error("Bank statement analysis is not available right now");

  const response = await fetch(`${GEMINI_GENERATE_CONTENT_URL}/${encodeURIComponent(appConfig.agents.visionModel)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: prompt }] },
      contents: [{ role: "user", parts: [
        { text: `Expected user's full name: ${expectedUserName?.trim() || "UNAVAILABLE â€” reject the document"}.` },
        { inline_data: { mime_type: mimeType, data: file.toString("base64") } },
      ] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 300,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object", additionalProperties: false,
          required: ["document_status", "period_start", "period_end", "incoming_total", "confidence", "warnings"],
          properties: {
            document_status: { type: "string", enum: ["accepted", "rejected"] },
            period_start: { type: ["string", "null"], description: "Inclusive YYYY-MM-DD statement period start." },
            period_end: { type: ["string", "null"], description: "Inclusive YYYY-MM-DD statement period end." },
            incoming_total: { type: ["number", "null"], minimum: 0, description: "Sum of visible MYR credit transactions only." },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            warnings: { type: "array", items: { type: "string" }, maxItems: 6 },
          },
        },
      },
    }),
  });
  if (!response.ok) throw new Error("Bank statement analysis could not be completed");

  const extracted = statementResultSchema.parse(JSON.parse(outputText(await response.json())));
  if (extracted.document_status !== "accepted" || !extracted.period_start || !extracted.period_end || extracted.incoming_total === null) {
    return { ...extracted, ledger_total: 0, difference: 0, status: "needs_review" };
  }
  const ledgerTotal = await ledgerTotalForPeriod(extracted.period_start, extracted.period_end);
  const difference = Math.round((extracted.incoming_total - ledgerTotal) * 100) / 100;
  return { ...extracted, ledger_total: ledgerTotal, difference, status: Math.abs(difference) < 0.01 ? "matched" : "difference_found" };
}
