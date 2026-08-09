import { z } from "zod";
import { appConfig } from "@/config";
import {
  commitmentExtractionOutputSchema,
  bankStatementExtractionOutputSchema,
  commitmentStatementExtractionOutputSchema,
  incomeExtractionOutputSchema,
  type BankStatementExtractionOutput,
  type CommitmentStatementExtractionOutput,
  type CommitmentExtractionOutput,
  commitmentPaymentVerificationOutputSchema,
  type CommitmentPaymentVerificationOutput,
  type ExtractionOutput,
  type IncomeExtractionOutput,
  kycVerificationOutputSchema,
  type KycVerificationOutput,
} from "@/contracts";
import { sanitizeExtractedCommitmentName } from "@/lib/commitments";

const GEMINI_GENERATE_CONTENT_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_EXTRACTED_AMOUNT = 50_000;

const extractedAmountSchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.replace(/[^\d,.-]/g, "").replace(/,/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : value;
}, z.number().finite().positive().nullable());

const incomeModelOutputSchema = z.object({
  occurred_on: z.string().date().nullable(),
  amount: extractedAmountSchema,
  source_type: z.enum(["gig_platform", "duitnow_qr_sale", "bank_transfer", "e_wallet", "cash"]).nullable(),
  description: z.string().max(500).nullable(),
  confidence: z.number().min(0).max(1),
  integrity_status: z.enum(["basic_checks_passed", "needs_review", "unavailable"]),
  integrity_signals: z.array(z.enum(["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"])),
  document_status: z.enum(["accepted", "rejected"]),
  rejection_reasons: z.array(z.enum(["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"])),
}).strict();

const commitmentModelOutputSchema = z.object({
  name: z.string().min(1).max(120).nullable(),
  category: z.enum(["housing", "vehicle_transport", "loan_financing", "credit_bnpl", "utilities_connectivity", "insurance_takaful", "education", "family_support", "business_work", "tax_statutory", "savings_contributions", "other", "instalment", "rent", "utility", "loan", "insurance"]).nullable(),
  amount: extractedAmountSchema,
  due_date: z.string().date().nullable(),
  recurring: z.boolean().nullable(),
  confidence: z.number().min(0).max(1),
  integrity_status: z.enum(["basic_checks_passed", "needs_review", "unavailable"]),
  integrity_signals: z.array(z.enum(["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"])),
  document_status: z.enum(["accepted", "rejected"]),
  rejection_reasons: z.array(z.enum(["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"])),
}).strict();

const bankStatementModelOutputSchema = z.object({
  // Some Gemini models return readable dates (for example, "01 Jul 2026")
  // despite the JSON schema request. Normalise them before final validation.
  period_start: z.string().nullable(),
  period_end: z.string().nullable(),
  income_credits: z.array(z.object({
    occurred_on: z.string().nullable(),
    amount: extractedAmountSchema,
  })).max(100),
  confidence: z.number().min(0).max(1),
  integrity_status: z.enum(["basic_checks_passed", "needs_review", "unavailable"]),
  integrity_signals: z.array(z.enum(["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"])),
  document_status: z.enum(["accepted", "rejected"]),
  rejection_reasons: z.array(z.enum(["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"])),
}).strict();

const commitmentStatementModelOutputSchema = z.object({
  period_start: z.string().date().nullable(),
  period_end: z.string().date().nullable(),
  debited_commitment_total: extractedAmountSchema,
  debited_commitment_count: z.number().int().nonnegative(),
  confidence: z.number().min(0).max(1),
  integrity_status: z.enum(["basic_checks_passed", "needs_review", "unavailable"]),
  integrity_signals: z.array(z.enum(["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"])),
  document_status: z.enum(["accepted", "rejected"]),
  rejection_reasons: z.array(z.enum(["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"])),
}).strict();

const commitmentPaymentModelOutputSchema = z.object({
  valid: z.boolean(),
  payment_date: z.string().date().nullable(),
  amount: extractedAmountSchema,
  confidence: z.number().min(0).max(1),
  reason: z.string().max(300),
  document_status: z.enum(["accepted", "rejected"]),
  rejection_reasons: z.array(z.enum(["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"])),
}).strict();

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type ImageExtractionOptions = {
  mimeType?: "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
  apiKey?: string;
  model?: string;
  fetcher?: Fetcher;
  expectedUserName?: string;
};

export type ProofConfidenceLabel = "Strong proof" | "Needs check";

export function getProofConfidenceLabel(confidence: number | null | undefined): ProofConfidenceLabel {
  return (confidence ?? 0) >= 0.7 ? "Strong proof" : "Needs check";
}

export function manualExtraction(kind: "income"): IncomeExtractionOutput;
export function manualExtraction(kind: "commitment"): CommitmentExtractionOutput;
export function manualExtraction(kind: "income" | "commitment"): ExtractionOutput;
export function manualExtraction(kind: "income" | "commitment"): ExtractionOutput {
  return kind === "income"
    ? { kind: "income", prefill: {}, confidence: 0, integrity: { status: "unavailable", signals: [] }, warnings: ["manual_entry"], document_verification: { status: "rejected", rejection_reasons: ["document_unreadable"] } }
    : { kind: "commitment", prefill: {}, confidence: 0, integrity: { status: "unavailable", signals: [] }, warnings: ["manual_entry"], document_verification: { status: "rejected", rejection_reasons: ["document_unreadable"] } };
}

const incomeResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["occurred_on", "amount", "source_type", "description", "confidence", "integrity_status", "integrity_signals", "document_status", "rejection_reasons"],
  properties: {
    occurred_on: { type: ["string", "null"], description: "Visible income date in YYYY-MM-DD, otherwise null." },
    amount: { type: ["number", "null"], minimum: 0, description: "Visible MYR income amount, otherwise null." },
    source_type: {
      anyOf: [
        { type: "string", enum: ["gig_platform", "duitnow_qr_sale", "bank_transfer", "e_wallet", "cash"] },
        { type: "null" },
      ],
    },
    description: { type: ["string", "null"], description: "Brief visible payout or merchant description. Never include account numbers." },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    integrity_status: { type: "string", enum: ["basic_checks_passed", "needs_review", "unavailable"] },
    integrity_signals: { type: "array", items: { type: "string", enum: ["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"] } },
    document_status: { type: "string", enum: ["accepted", "rejected"] },
    rejection_reasons: { type: "array", items: { type: "string", enum: ["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"] } },
  },
} as const;

const commitmentResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "category", "amount", "due_date", "recurring", "confidence", "integrity_status", "integrity_signals", "document_status", "rejection_reasons"],
  properties: {
    name: { type: ["string", "null"], description: "Short commitment label, never the account holder or customer name. For an electricity bill, use exactly 'electricity bill'; otherwise use the visible bill, landlord, or commitment name, or null." },
    category: {
      anyOf: [
        { type: "string", enum: ["housing", "vehicle_transport", "loan_financing", "credit_bnpl", "utilities_connectivity", "insurance_takaful", "education", "family_support", "business_work", "tax_statutory", "savings_contributions", "other", "instalment", "rent", "utility", "loan", "insurance"] },
        { type: "null" },
      ],
    },
    amount: { type: ["number", "null"], minimum: 0, description: "Visible MYR amount, otherwise null." },
    due_date: { type: ["string", "null"], description: "Visible due date in YYYY-MM-DD, otherwise null." },
    recurring: { type: ["boolean", "null"], description: "True only when a repeating schedule is visible, otherwise null." },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    integrity_status: { type: "string", enum: ["basic_checks_passed", "needs_review", "unavailable"] },
    integrity_signals: { type: "array", items: { type: "string", enum: ["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"] } },
    document_status: { type: "string", enum: ["accepted", "rejected"] },
    rejection_reasons: { type: "array", items: { type: "string", enum: ["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"] } },
  },
} as const;

const commitmentStatementResponseSchema = {
  type: "object", additionalProperties: false,
  required: ["period_start", "period_end", "debited_commitment_total", "debited_commitment_count", "confidence", "integrity_status", "integrity_signals", "document_status", "rejection_reasons"],
  properties: {
    period_start: { type: ["string", "null"] }, period_end: { type: ["string", "null"] }, debited_commitment_total: { type: ["number", "null"], minimum: 0 }, debited_commitment_count: { type: "integer", minimum: 0 }, confidence: { type: "number", minimum: 0, maximum: 1 },
    integrity_status: { type: "string", enum: ["basic_checks_passed", "needs_review", "unavailable"] }, integrity_signals: { type: "array", items: { type: "string", enum: ["visual_inconsistency", "synthetic_image_signals", "missing_transaction_details"] } }, document_status: { type: "string", enum: ["accepted", "rejected"] }, rejection_reasons: { type: "array", items: { type: "string", enum: ["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"] } },
  },
} as const;

const integrityInstruction = `Also perform a basic visual integrity screen. This cannot prove an image or transaction is genuine. Use basic_checks_passed only when no obvious visual inconsistency, synthetic-image signal, or missing transaction context is visible. Use needs_review when any such signal is visible, and unavailable when the image cannot be assessed. Return only the applicable integrity_signals.`;

const incomePrompt = `You extract a user-editable income prefill from one Malaysian proof image or PDF. Supported formats are a gig-platform payout screen, DuitNow QR sale receipt, e-wallet receipt, bank-transfer receipt, or bank statement showing a credit transaction. Reject all other document types. If a visible account holder, recipient, or payee name differs from the expected user's full name, reject it with document_not_in_user_name. If no user name is visible but the document is otherwise supported and readable, accept it as low-confidence evidence: set document_status accepted, include user_name_not_visible in rejection_reasons, and set confidence no higher than 0.49. Set document_status accepted with an empty rejection_reasons array only when the visible name matches. When rejected, do not prefill fields. Return only values visibly supported by the document; use null for unavailable values. For bank statements, extract one visible incoming or credited transaction only, never a running balance, opening balance, closing balance, or total balance. Always extract the visible received amount: prioritize NET PAYOUT, AMOUNT PAID, AMOUNT RECEIVED, or CREDITED AMOUNT over gross totals, fees, and balances. Convert dates to YYYY-MM-DD and amounts to a positive MYR number without currency symbols or thousands separators. Classify bank-statement credits as bank_transfer. Keep description short and never include account numbers, card numbers, phone numbers, or transaction IDs. Do not invent information. ${integrityInstruction}`;

const commitmentPrompt = `You extract a user-editable commitment prefill from one Malaysian proof image or PDF. Supported formats are a bill, instalment notice, rental slip, loan notice, or insurance notice. Reject all other document types. If a visible account holder, customer, tenant, borrower, or insured name differs from the expected user's full name, reject it with document_not_in_user_name. If no user name is visible but the document is otherwise supported and readable, accept it as low-confidence evidence: set document_status accepted, include user_name_not_visible in rejection_reasons, and set confidence no higher than 0.49. Set document_status accepted with an empty rejection_reasons array only when the visible name matches. When rejected, do not prefill fields. Return only values visibly supported by the document; use null for unavailable values. Set name to a short description of the commitment, never the account holder or customer name. For an electricity bill, set name exactly to "electricity bill". Convert due_date to YYYY-MM-DD and amount to a positive MYR number without currency symbols. Mark recurring true only when the image explicitly shows a repeating payment schedule. Classify the visible commitment. Do not invent information. ${integrityInstruction}`;

const bankStatementPrompt = `You verify one Malaysian bank statement or e-wallet statement image or PDF against a user's saved income. Reject anything that is neither a bank statement nor an e-wallet statement. If a visible account holder name differs from the expected user's full name, reject it with document_not_in_user_name. If no name is visible but it is otherwise readable, accept it at confidence no higher than 0.49 and include user_name_not_visible. Extract the visible statement period and every visible incoming credit that is likely earnings, such as gig-platform payouts, customer payments, sales receipts, salary, or service payments. For each credit, return only its date and positive MYR amount. Exclude debits, balances, transfers between the account holder's own accounts, refunds, loans, and unclear transactions. Do not return a total, descriptions, account numbers, card numbers, reference numbers, or personally sensitive identifiers. Use an empty income_credits array if no qualifying credit can be read. Return exactly one JSON object with period_start, period_end, income_credits, confidence, integrity_status, integrity_signals, document_status, and rejection_reasons. Use YYYY-MM-DD for all dates. document_status is accepted for a readable bank or e-wallet statement unless it is unsupported, unreadable, or visibly belongs to somebody else. integrity_status is a separate visual-quality assessment and must never reject an otherwise supported statement. Do not invent information. ${integrityInstruction}`;

const commitmentStatementPrompt = `You verify one Malaysian bank statement or e-wallet statement image or PDF against a user's saved regular commitments. Reject anything that is neither a bank statement nor an e-wallet statement. If a visible account holder name differs from the expected user's full name, reject it with document_not_in_user_name. If no name is visible but it is otherwise readable, accept it at confidence no higher than 0.49 and include user_name_not_visible. Extract the visible statement period and sum only visible outgoing debits that are likely regular commitments, such as rent, loan or vehicle instalments, utilities, insurance or takaful, education fees, BNPL repayments, and family support. Exclude balances, income credits, cash withdrawals, transfers between the account holder's own accounts, card spending, refunds, and unclear transactions. Do not return transactions, descriptions, account numbers, card numbers, reference numbers, or personally sensitive identifiers. If the period or qualifying debited total cannot be read reliably, return null for that value and lower confidence. Do not invent information. ${integrityInstruction}`;

function outputText(response: unknown): string {
  if (!response || typeof response !== "object" || !("candidates" in response) || !Array.isArray(response.candidates)) {
    throw new Error("Gemini response did not contain candidates");
  }

  for (const candidate of response.candidates) {
    if (!candidate || typeof candidate !== "object" || !("content" in candidate) || !candidate.content || typeof candidate.content !== "object" || !("parts" in candidate.content) || !Array.isArray(candidate.content.parts)) continue;

    for (const content of candidate.content.parts) {
      if (
        content &&
        typeof content === "object" &&
        "text" in content &&
        typeof content.text === "string"
      ) {
        return content.text;
      }
    }
  }

  throw new Error("Gemini response did not contain text");
}

async function runVisionExtraction(
  kind: "income" | "commitment" | "statement" | "commitment_statement" | "commitment_payment",
  image: Buffer,
  options: ImageExtractionOptions,
  context?: string,
): Promise<unknown> {
  const apiKey = options.apiKey ?? appConfig.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Gemini API is not configured");

  const fetcher = options.fetcher ?? fetch;
  const model = options.model ?? appConfig.agents.visionModel;
  const request = {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: kind === "income" ? incomePrompt : kind === "commitment" ? commitmentPrompt : kind === "statement" ? bankStatementPrompt : kind === "commitment_statement" ? commitmentStatementPrompt : "You verify payment receipts, bank transfer confirmations, or e-wallet payment proof. Return only the requested JSON. A valid proof must show a completed outgoing payment, readable payment date and amount, and a recipient or reference consistent with the scheduled commitment. A payment may be up to seven days before or after its scheduled date. Reject bills, invoices, pending transfers, unrelated transfers, unreadable documents, and dates outside that window." }],
      },
      contents: [
        {
          role: "user",
          parts: [
            { text: `Expected user's full name: ${options.expectedUserName?.trim() || "UNAVAILABLE — reject with user_name_not_visible"}. Extract and verify this proof image or PDF.` },
            ...(context ? [{ text: context }] : []),
            {
              inline_data: {
                mime_type: options.mimeType ?? "image/jpeg",
                data: image.toString("base64"),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 300,
        responseMimeType: "application/json",
        // Gemini 3.1 flash-lite rejects the nested statement-credit schema at
        // request time. The returned JSON is still validated strictly below.
        ...(kind === "statement" ? {} : { responseJsonSchema: kind === "income" ? incomeResponseSchema : kind === "commitment" ? commitmentResponseSchema : kind === "commitment_statement" ? commitmentStatementResponseSchema : { type: "object", additionalProperties: false, required: ["valid", "payment_date", "amount", "confidence", "reason", "document_status", "rejection_reasons"], properties: { valid: { type: "boolean" }, payment_date: { type: ["string", "null"] }, amount: { type: ["number", "null"] }, confidence: { type: "number", minimum: 0, maximum: 1 }, reason: { type: "string" }, document_status: { type: "string", enum: ["accepted", "rejected"] }, rejection_reasons: { type: "array", items: { type: "string", enum: ["unsupported_document_type", "document_not_in_user_name", "user_name_not_visible", "document_unreadable"] } } } } }),
      },
    }),
  } satisfies RequestInit;
  let response: Response | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetcher(`${GEMINI_GENERATE_CONTENT_URL}/${encodeURIComponent(model)}:generateContent`, request);
    if (response.ok || ![500, 502, 503, 504].includes(response.status) || attempt === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }

  if (!response?.ok) throw new Error(`Gemini request failed with status ${response?.status ?? "unknown"}`);
  return JSON.parse(outputText(await response.json()));
}

const accountNumberPattern = /(?:\b(?:a\/?c|acct|account)(?:\s*(?:no\.?|number))?\s*[:#-]?\s*)?\b(?:\d[\s-]?){8,17}\d\b/gi;

const monthNumbers: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

const supportedIntegritySignals = new Set([
  "visual_inconsistency",
  "synthetic_image_signals",
  "missing_transaction_details",
]);

function normaliseStatementDate(value: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const readable = value.trim().match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (!readable) return null;
  const month = monthNumbers[readable[2].slice(0, 3).toLowerCase()];
  if (!month) return null;
  return `${readable[3]}-${month}-${readable[1].padStart(2, "0")}`;
}

function normaliseBankStatementModelOutput(raw: unknown) {
  if (!raw || typeof raw !== "object") return raw;
  const value = raw as Record<string, unknown>;
  const period = typeof value.statement_period === "string"
    ? value.statement_period.split(/\s+-\s+/).map((part) => part.trim())
    : [];
  const credits = Array.isArray(value.income_credits) ? value.income_credits.map((credit) => {
    const item = credit && typeof credit === "object" ? credit as Record<string, unknown> : {};
    return { occurred_on: item.occurred_on ?? item.date ?? null, amount: item.amount ?? null };
  }) : [];
  const documentType = typeof value.document_type === "string" ? value.document_type.toLowerCase() : "";
  const isStatement = documentType === "bank_statement" || documentType === "e_wallet_statement" || documentType === "ewallet_statement";
  const explicitlyRejected = value.document_status === "rejected" || value.status === "rejected";
  const explicitlyAccepted = value.document_status === "accepted" || value.status === "accepted";
  const documentStatus = explicitlyRejected ? "rejected" : explicitlyAccepted || isStatement ? "accepted" : "rejected";
  return {
    period_start: value.period_start ?? period[0] ?? null,
    period_end: value.period_end ?? period[1] ?? null,
    income_credits: credits,
    confidence: value.confidence ?? (documentStatus === "accepted" ? 0.75 : 0),
    integrity_status: value.integrity_status ?? (value.integrity_signals === "basic_checks_passed" ? "basic_checks_passed" : value.integrity_signals === "needs_review" ? "needs_review" : "unavailable"),
    // Statement responses do not use responseJsonSchema because Gemini 3.1
    // rejects its nested credits schema. Keep the supported assessment while
    // ignoring extra model-specific signal labels rather than rejecting an
    // otherwise readable statement.
    integrity_signals: Array.isArray(value.integrity_signals)
      ? value.integrity_signals.filter((signal): signal is string => typeof signal === "string" && supportedIntegritySignals.has(signal))
      : [],
    document_status: documentStatus,
    rejection_reasons: Array.isArray(value.rejection_reasons) ? value.rejection_reasons : [],
  };
}

function withoutAccountNumbers(description: string): { description?: string; wasSanitized: boolean } {
  const sanitized = description
    .replace(accountNumberPattern, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/^[\s,;:-]+|[\s,;:-]+$/g, "")
    .trim();

  return { description: sanitized || undefined, wasSanitized: sanitized !== description.trim() };
}

function incomeResult(raw: unknown): IncomeExtractionOutput {
  const extracted = incomeModelOutputSchema.parse(raw);
  const warnings: string[] = [];
  const prefill: IncomeExtractionOutput["prefill"] = {};
  const userNameNotVisible = extracted.document_status === "accepted" && extracted.rejection_reasons.includes("user_name_not_visible");
  if (userNameNotVisible) warnings.push("user_name_not_visible_low_confidence");

  if (extracted.document_status === "accepted" && extracted.occurred_on) prefill.occurred_on = extracted.occurred_on;
  if (extracted.document_status === "accepted" && extracted.source_type) prefill.source_type = extracted.source_type;
  if (extracted.document_status === "accepted" && extracted.amount && extracted.amount <= MAX_EXTRACTED_AMOUNT) prefill.amount = extracted.amount;
  if (extracted.amount && extracted.amount > MAX_EXTRACTED_AMOUNT) warnings.push("amount_exceeds_limit");

  if (extracted.document_status === "accepted" && extracted.description) {
    const description = withoutAccountNumbers(extracted.description);
    if (description.description) prefill.description = description.description;
    if (description.wasSanitized) warnings.push("account_number_removed");
  }

  return incomeExtractionOutputSchema.parse({
    kind: "income",
    prefill,
    confidence: userNameNotVisible ? Math.min(extracted.confidence, 0.49) : extracted.confidence,
    integrity: { status: extracted.integrity_status, signals: extracted.integrity_signals },
    warnings,
    document_verification: { status: extracted.document_status, rejection_reasons: extracted.rejection_reasons },
  });
}

function commitmentResult(raw: unknown): CommitmentExtractionOutput {
  const extracted = commitmentModelOutputSchema.parse(raw);
  const warnings: string[] = [];
  const prefill: CommitmentExtractionOutput["prefill"] = {};
  const userNameNotVisible = extracted.document_status === "accepted" && extracted.rejection_reasons.includes("user_name_not_visible");
  if (userNameNotVisible) warnings.push("user_name_not_visible_low_confidence");

  if (extracted.document_status === "accepted" && extracted.name) {
    const cleaned = sanitizeExtractedCommitmentName(extracted.name);
    if (cleaned) prefill.name = cleaned;
    if (cleaned !== extracted.name.trim()) warnings.push("account_number_removed");
  }
  if (extracted.document_status === "accepted" && extracted.category) prefill.category = extracted.category;
  if (extracted.document_status === "accepted" && extracted.due_date) prefill.due_date = extracted.due_date;
  if (extracted.document_status === "accepted" && extracted.recurring !== null) prefill.recurring = extracted.recurring;
  if (extracted.document_status === "accepted" && extracted.amount && extracted.amount <= MAX_EXTRACTED_AMOUNT) prefill.amount = extracted.amount;
  if (extracted.amount && extracted.amount > MAX_EXTRACTED_AMOUNT) warnings.push("amount_exceeds_limit");

  return commitmentExtractionOutputSchema.parse({
    kind: "commitment",
    prefill,
    confidence: userNameNotVisible ? Math.min(extracted.confidence, 0.49) : extracted.confidence,
    integrity: { status: extracted.integrity_status, signals: extracted.integrity_signals },
    warnings,
    document_verification: { status: extracted.document_status, rejection_reasons: extracted.rejection_reasons },
  });
}

/** Extracts a validated, sanitised income prefill. It never writes to the database. */
export async function extractIncomeFromImage(
  image: Buffer,
  options: ImageExtractionOptions = {},
): Promise<IncomeExtractionOutput> {
  try {
    return incomeResult(await runVisionExtraction("income", image, options));
  } catch {
    return manualExtraction("income");
  }
}

/** Extracts a validated commitment prefill. It never writes to the database. */
export async function extractCommitmentFromImage(
  image: Buffer,
  options: ImageExtractionOptions = {},
): Promise<CommitmentExtractionOutput> {
  try {
    return commitmentResult(await runVisionExtraction("commitment", image, options));
  } catch {
    return manualExtraction("commitment");
  }
}

/** Extracts a privacy-preserving income total from a bank statement. */
export async function extractBankStatementIncome(
  image: Buffer,
  options: ImageExtractionOptions = {},
): Promise<BankStatementExtractionOutput> {
  try {
    const extracted = bankStatementModelOutputSchema.parse(normaliseBankStatementModelOutput(await runVisionExtraction("statement", image, options)));
    const nameNotVisible = extracted.document_status === "accepted" && extracted.rejection_reasons.includes("user_name_not_visible");
    return bankStatementExtractionOutputSchema.parse({
      period_start: normaliseStatementDate(extracted.period_start),
      period_end: normaliseStatementDate(extracted.period_end),
      income_credits: extracted.income_credits.flatMap((credit) => {
        const occurredOn = normaliseStatementDate(credit.occurred_on);
        return occurredOn && credit.amount ? [{ occurred_on: occurredOn, amount: credit.amount }] : [];
      }),
      confidence: nameNotVisible ? Math.min(extracted.confidence, 0.49) : extracted.confidence,
      integrity: { status: extracted.integrity_status, signals: extracted.integrity_signals },
      warnings: nameNotVisible ? ["user_name_not_visible_low_confidence"] : [],
      document_verification: { status: extracted.document_status, rejection_reasons: extracted.rejection_reasons },
    });
  } catch {
    return { period_start: null, period_end: null, income_credits: [], confidence: 0, integrity: { status: "unavailable", signals: [] }, warnings: ["statement_unreadable"], document_verification: { status: "rejected", rejection_reasons: ["document_unreadable"] } };
  }
}

/** Validates one payment proof against its scheduled commitment occurrence. */
export async function verifyCommitmentPaymentProof(
  image: Buffer,
  schedule: { name: string; dueDate: string; scheduledAmount: number },
  options: ImageExtractionOptions = {},
): Promise<CommitmentPaymentVerificationOutput> {
  try {
    const extracted = commitmentPaymentModelOutputSchema.parse(await runVisionExtraction(
      "commitment_payment",
      image,
      options,
      `Scheduled commitment: ${schedule.name}. Scheduled date: ${schedule.dueDate}. Scheduled amount: MYR ${schedule.scheduledAmount.toFixed(2)}. Accept only a completed payment made from 7 days before through 7 days after the scheduled date; the amount may differ from the scheduled amount.`,
    ));
    const inWindow = extracted.payment_date !== null
      && Math.abs(Date.parse(`${extracted.payment_date}T00:00:00Z`) - Date.parse(`${schedule.dueDate}T00:00:00Z`)) <= 7 * 86_400_000;
    return commitmentPaymentVerificationOutputSchema.parse({
      valid: extracted.valid && extracted.document_status === "accepted" && inWindow,
      payment_date: extracted.payment_date,
      amount: extracted.amount,
      confidence: extracted.confidence,
      reason: inWindow ? extracted.reason : "The payment date must be within seven days of the scheduled date.",
      document_verification: { status: extracted.document_status, rejection_reasons: extracted.rejection_reasons },
    });
  } catch {
    return { valid: false, payment_date: null, amount: null, confidence: 0, reason: "The payment proof could not be verified.", document_verification: { status: "rejected", rejection_reasons: ["document_unreadable"] } };
  }
}

/** Extracts a privacy-preserving total of regular outgoing commitments from a statement. */
export async function extractBankStatementCommitments(
  image: Buffer,
  options: ImageExtractionOptions = {},
): Promise<CommitmentStatementExtractionOutput> {
  try {
    const extracted = commitmentStatementModelOutputSchema.parse(await runVisionExtraction("commitment_statement", image, options));
    const nameNotVisible = extracted.document_status === "accepted" && extracted.rejection_reasons.includes("user_name_not_visible");
    return commitmentStatementExtractionOutputSchema.parse({
      period_start: normaliseStatementDate(extracted.period_start),
      period_end: normaliseStatementDate(extracted.period_end),
      debited_commitment_total: extracted.debited_commitment_total,
      debited_commitment_count: extracted.debited_commitment_count,
      confidence: nameNotVisible ? Math.min(extracted.confidence, 0.49) : extracted.confidence,
      integrity: { status: extracted.integrity_status, signals: extracted.integrity_signals },
      warnings: nameNotVisible ? ["user_name_not_visible_low_confidence"] : [],
      document_verification: { status: extracted.document_status, rejection_reasons: extracted.rejection_reasons },
    });
  } catch {
    return { period_start: null, period_end: null, debited_commitment_total: null, debited_commitment_count: 0, confidence: 0, integrity: { status: "unavailable", signals: [] }, warnings: ["statement_unreadable"], document_verification: { status: "rejected", rejection_reasons: ["document_unreadable"] } };
  }
}

/** Screens an ID image and selfie for basic submission completeness only. */
export async function verifyKycImages(
  idImage: Buffer,
  selfieImage: Buffer,
  options: ImageExtractionOptions = {},
): Promise<KycVerificationOutput> {
  const apiKey = options.apiKey ?? appConfig.env.GEMINI_API_KEY;
  if (!apiKey) return { status: "needs_review", document_readable: false, selfie_present: false, face_consistent: false, warnings: ["automated_check_unavailable"] };
  const response = await (options.fetcher ?? fetch)(`${GEMINI_GENERATE_CONTENT_URL}/${encodeURIComponent(options.model ?? appConfig.agents.visionModel)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: "Review two user-provided images for KYC submission completeness: an ID document and a selfie. Do not identify the person, infer protected traits, extract or return ID numbers, or make a legal identity decision. Mark face_consistent true only if a visible face in the ID photo and selfie appear visually consistent; otherwise false. verified is allowed only when document_readable, selfie_present, and face_consistent are all true. Use needs_review for unclear images and rejected only when a required image is clearly missing or unusable. Return JSON only." }] },
      contents: [{ role: "user", parts: [
        { text: "First image is the identity document; second image is the selfie." },
        { inline_data: { mime_type: options.mimeType ?? "image/jpeg", data: idImage.toString("base64") } },
        { inline_data: { mime_type: options.mimeType ?? "image/jpeg", data: selfieImage.toString("base64") } },
      ] }],
      generationConfig: { temperature: 0, maxOutputTokens: 200, responseMimeType: "application/json", responseJsonSchema: { type: "object", additionalProperties: false, required: ["status", "document_readable", "selfie_present", "face_consistent", "warnings"], properties: { status: { type: "string", enum: ["verified", "needs_review", "rejected"] }, document_readable: { type: "boolean" }, selfie_present: { type: "boolean" }, face_consistent: { type: "boolean" }, warnings: { type: "array", items: { type: "string" }, maxItems: 8 } } } },
    }),
  });
  if (!response.ok) return { status: "needs_review", document_readable: false, selfie_present: false, face_consistent: false, warnings: ["automated_check_unavailable"] };
  try { return kycVerificationOutputSchema.parse(JSON.parse(outputText(await response.json()))); }
  catch { return { status: "needs_review", document_readable: false, selfie_present: false, face_consistent: false, warnings: ["automated_check_unavailable"] }; }
}
