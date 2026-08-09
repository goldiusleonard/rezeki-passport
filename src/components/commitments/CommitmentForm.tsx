"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FileImage, Keyboard, LoaderCircle, ScanLine, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import {
  commitmentExtractionOutputSchema,
  createCommitmentSchema,
  type Commitment,
  type CommitmentCategory,
  type CommitmentFrequency,
} from "@/contracts";
import { VISION_CONSENT_POLICY_VERSION } from "@/config/vision-consent";
import {
  commitmentCategoryLabels,
  commitmentFrequencyLabels,
  malaysiaDate,
  normaliseFrequency,
} from "@/lib/commitments";
import styles from "./commitments.module.css";

type AiField = "name" | "category" | "amount" | "dueDate" | "frequency";

const categoryOptions: CommitmentCategory[] = [
  "housing",
  "vehicle_transport",
  "loan_financing",
  "credit_bnpl",
  "utilities_connectivity",
  "insurance_takaful",
  "education",
  "family_support",
  "business_work",
  "tax_statutory",
  "savings_contributions",
  "other",
];

const frequencyOptions: CommitmentFrequency[] = [
  "none",
  "weekly",
  "fortnightly",
  "monthly",
  "quarterly",
  "yearly",
];

const legacyCategoryMap: Partial<Record<CommitmentCategory, CommitmentCategory>> = {
  rent: "housing",
  utility: "utilities_connectivity",
  loan: "loan_financing",
  insurance: "insurance_takaful",
  instalment: "loan_financing",
};

type EntryMode = "manual" | "proof";

const rejectionMessages: Record<string, string> = {
  unsupported_document_type: "This image is not a commitment proof document.",
  document_not_in_user_name: "The document is not under your name.",
  user_name_not_visible: "Your full name is not visible on the document.",
  document_unreadable: "The document is unreadable. Upload a clearer image.",
};

type FormFields = {
  name: string;
  category: CommitmentCategory;
  amount: string;
  amountIsEstimate: boolean;
  dueDate: string;
  frequency: CommitmentFrequency;
  notes: string;
};

type CommitmentFormProps = {
  commitment: Commitment | null;
  onCancel: () => void;
  onSaved: () => void;
  onUnauthenticated?: () => void;
};

class SessionExpiredError extends Error {}

function initialFields(commitment: Commitment | null): FormFields {
  const rawCategory = commitment?.category ?? "housing";
  return {
    name: commitment?.name ?? "",
    category: legacyCategoryMap[rawCategory] ?? rawCategory,
    amount: commitment ? String(Number(commitment.amount)) : "",
    amountIsEstimate: commitment?.amount_is_estimate ?? false,
    dueDate: commitment?.due_date ?? "",
    frequency: commitment ? normaliseFrequency(commitment) : "monthly",
    notes: commitment?.notes ?? "",
  };
}

async function responseMessage(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

export function CommitmentForm({ commitment, onCancel, onSaved, onUnauthenticated }: CommitmentFormProps) {
  const [mode, setMode] = useState<EntryMode>("proof");
  const [fields, setFields] = useState<FormFields>(() => initialFields(commitment));
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [proofPath, setProofPath] = useState<string | null>(commitment?.proof_image_path ?? null);
  const [aiConsent, setAiConsent] = useState(false);
  const [aiFields, setAiFields] = useState<Set<AiField>>(new Set());
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [extractionConfidence, setExtractionConfidence] = useState<number | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormFields, string>>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"upload" | "extract" | "save" | null>(null);
  const [clientRequestId] = useState(() => crypto.randomUUID());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const orphanPathRef = useRef<string | null>(null);
  const nameInputId = useId();

  useEffect(() => () => {
    const orphan = orphanPathRef.current;
    if (orphan) void removeOrphan(orphan);
  }, []);

  function throwIfSessionExpired(response: Response) {
    if (response.status !== 401) return;
    onUnauthenticated?.();
    throw new SessionExpiredError();
  }

  function clearPreview() {
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
  }

  async function switchToManual() {
    setMode("manual");
    setAiConsent(false);
    setAiFields(new Set());
    setExtractionWarnings([]);
    setExtractionConfidence(null);
    setFile(null);
    clearPreview();
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (orphanPathRef.current) {
      const orphan = orphanPathRef.current;
      orphanPathRef.current = null;
      const response = await fetch("/api/evidence/upload", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evidence_path: orphan }),
      });
      if (response.status === 401) {
        onUnauthenticated?.();
        return;
      }
      if (response.ok) setProofPath(commitment?.proof_image_path ?? null);
      else orphanPathRef.current = orphan;
    } else if (!commitment?.proof_image_path) {
      setProofPath(null);
    }
  }

  async function removeOrphan(path: string) {
    await fetch("/api/evidence/upload", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evidence_path: path }),
      keepalive: true,
    }).catch(() => undefined);
  }

  function closeForm(nextOpen: boolean) {
    if (!nextOpen && busy) return;
    if (!nextOpen && orphanPathRef.current) {
      const orphan = orphanPathRef.current;
      orphanPathRef.current = null;
      void removeOrphan(orphan);
    }
    if (!nextOpen) onCancel();
  }

  function updateField<Key extends keyof FormFields>(key: Key, value: FormFields[Key]) {
    setFields((current) => ({ ...current, [key]: value }));
    setError("");
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setNotice("");
    setError("");
    if (!selected) {
      setFile(null);
      clearPreview();
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(selected.type)) {
      setError("Choose a PNG, JPG, JPEG, WEBP, or PDF proof file.");
      event.target.value = "";
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setError("Proof files must be 10 MB or smaller.");
      event.target.value = "";
      return;
    }
    if (orphanPathRef.current) {
      const orphan = orphanPathRef.current;
      orphanPathRef.current = null;
      void removeOrphan(orphan);
    }
    clearPreview();
    setFile(selected);
    setPreviewUrl(selected.type === "application/pdf" ? null : URL.createObjectURL(selected));
    setProofPath(commitment?.proof_image_path ?? null);
  }

  async function uploadSelectedFile(): Promise<string | null> {
    if (!file) return proofPath;
    if (orphanPathRef.current) return orphanPathRef.current;

    setBusy("upload");
    const form = new FormData();
    form.append("file", file);
    const response = await fetch("/api/evidence/upload", { method: "POST", body: form });
    throwIfSessionExpired(response);
    if (!response.ok) throw new Error(await responseMessage(response, "Unable to upload the image"));
    const body = await response.json() as { evidence_path: string };
    orphanPathRef.current = body.evidence_path;
    setProofPath(body.evidence_path);
    return body.evidence_path;
  }

  async function extractProof() {
    setError("");
    setNotice("");
    if (!file && !proofPath) {
      setError("Choose a proof image or PDF first.");
      return;
    }
    if (!aiConsent) {
      setError("Please confirm that the image may be processed before reading it.");
      return;
    }

    try {
      const path = await uploadSelectedFile();
      if (!path) throw new Error("Choose a proof image or PDF first.");
      setBusy("extract");
      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "commitment",
          evidence_path: path,
          consent_confirmed: true,
          consent_policy_version: VISION_CONSENT_POLICY_VERSION,
        }),
      });
      throwIfSessionExpired(response);
      if (!response.ok) throw new Error(await responseMessage(response, "Unable to read the image"));
      const extraction = commitmentExtractionOutputSchema.parse(await response.json());
      if (extraction.document_verification.status === "rejected") {
        setExtractionConfidence(null);
        setExtractionWarnings(extraction.warnings);
        setError(extraction.document_verification.rejection_reasons.map((reason) => rejectionMessages[reason]).join(" "));
        return;
      }
      const prefill = extraction.prefill;
      const extractedCategory = prefill.category
        ? legacyCategoryMap[prefill.category] ?? prefill.category
        : undefined;
      const suggested = new Set<AiField>();

      setFields((current) => {
        const next = { ...current };
        if (prefill.name) {
          next.name = prefill.name;
          suggested.add("name");
        }
        if (extractedCategory) {
          next.category = extractedCategory;
          suggested.add("category");
        }
        if (prefill.amount) {
          next.amount = String(prefill.amount);
          suggested.add("amount");
        }
        if (prefill.due_date) {
          next.dueDate = prefill.due_date;
          suggested.add("dueDate");
        }
        if (prefill.recurring === true && current.frequency === "none") {
          next.frequency = "monthly";
          suggested.add("frequency");
        } else if (prefill.recurring === false) {
          next.frequency = "none";
          suggested.add("frequency");
        }
        return next;
      });
      setAiFields(suggested);
      setExtractionConfidence(extraction.confidence);
      setExtractionWarnings(extraction.warnings);

      const extractedCount = Object.keys(prefill).length;
      setNotice(
        extractedCount > 0
          ? extraction.confidence < 0.7
            ? "Needs careful review — suggested details may be incomplete."
            : "Suggested details added. Please check every field before saving."
          : "We could not read enough detail from this image. You can still complete the form manually.",
      );
    } catch (cause) {
      if (cause instanceof SessionExpiredError) return;
      setError(cause instanceof Error ? cause.message : "Unable to read the image");
    } finally {
      setBusy(null);
    }
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setFieldErrors({});

    try {
      setBusy("save");
      const path = mode === "manual" ? (commitment?.proof_image_path ?? null) : file ? await uploadSelectedFile() : proofPath;
      const parsed = createCommitmentSchema.safeParse({
        name: fields.name,
        category: fields.category,
        amount: Number(fields.amount),
        amount_is_estimate: fields.amountIsEstimate,
        due_date: fields.dueDate,
        frequency: fields.frequency,
        notes: fields.notes.trim() || null,
        proof_image_path: path,
        ...(commitment ? {} : { client_request_id: clientRequestId }),
      });
      if (!parsed.success) {
        const nextErrors: Partial<Record<keyof FormFields, string>> = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? "");
          if (key === "name") nextErrors.name = issue.message;
          if (key === "amount") nextErrors.amount = issue.message;
          if (key === "due_date") nextErrors.dueDate = issue.message;
          if (key === "category") nextErrors.category = issue.message;
          if (key === "frequency") nextErrors.frequency = issue.message;
          if (key === "notes") nextErrors.notes = issue.message;
        }
        setFieldErrors(nextErrors);
        const first = Object.keys(nextErrors)[0];
        if (first === "name") document.getElementById(nameInputId)?.focus();
        throw new Error(parsed.error.issues[0]?.message ?? "Check the form details");
      }

      const response = await fetch(
        commitment ? `/api/commitments/${commitment.commitment_id}` : "/api/commitments",
        {
          method: commitment ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            commitment
              ? { ...parsed.data, expected_updated_at: commitment.updated_at }
              : parsed.data,
          ),
        },
      );
      throwIfSessionExpired(response);
      if (!response.ok) throw new Error(await responseMessage(response, "Unable to save commitment"));

      orphanPathRef.current = null;
      onSaved();
      onCancel();
    } catch (cause) {
      if (cause instanceof SessionExpiredError) return;
      setError(cause instanceof Error ? cause.message : "Unable to save commitment");
    } finally {
      setBusy(null);
    }
  }

  async function removeProof() {
    if (orphanPathRef.current) {
      const orphan = orphanPathRef.current;
      orphanPathRef.current = null;
      await removeOrphan(orphan);
    }
    setFile(null);
    clearPreview();
    setProofPath(null);
    setNotice("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const isPastDate = Boolean(fields.dueDate && fields.dueDate < malaysiaDate());
  const title = commitment ? "Edit commitment" : "Add a commitment";

  return (
    <section className={styles.inlineForm} aria-describedby="commitment-form-description">
      <div className={styles.inlineFormHeader}>
        <div>
          <h2 className={styles.formTitle}>{title}</h2>
          <p id="commitment-form-description">Add a payment your income needs to cover. Start with a proof image or PDF to prefill the details.</p>
        </div>
      </div>

        <form className={styles.commitmentForm} onSubmit={submitForm} noValidate>
          <div className={styles.formBody}>
            <fieldset className={styles.modeGroup}>
              <legend className={styles.srOnly}>Entry method</legend>
              <button
                type="button"
                className={mode === "manual" ? styles.modeActive : styles.modeButton}
                onClick={() => void switchToManual()}
                aria-pressed={mode === "manual"}
              >
                <Keyboard aria-hidden="true" />
                <span><strong>Enter manually</strong><small>Fast and no document needed</small></span>
              </button>
              <button
                type="button"
                className={mode === "proof" ? styles.modeActive : styles.modeButton}
                onClick={() => setMode("proof")}
                aria-pressed={mode === "proof"}
              >
                <ScanLine aria-hidden="true" />
                <span><strong>Use proof file</strong><small>We can suggest the details</small></span>
              </button>
            </fieldset>

            {mode === "proof" && (
              <section className={styles.proofPanel} aria-labelledby="proof-heading">
                <div className={styles.proofHeading}>
                  <FileImage aria-hidden="true" />
                  <div><h3 id="proof-heading">Bill or payment notice</h3><p>PNG, JPG, WEBP, or PDF, up to 10 MB.</p></div>
                </div>
                <input
                  ref={fileInputRef}
                  className={styles.fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                  onChange={chooseFile}
                  aria-label="Choose a proof file"
                />
                {(file || proofPath) && (
                  <div className={styles.fileStatus}>
                    <span>{file?.name ?? "Proof file attached"}</span>
                    <button type="button" onClick={() => void removeProof()} disabled={Boolean(busy)}>
                      <Trash2 aria-hidden="true" /> Remove
                    </button>
                  </div>
                )}
                {previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="Selected proof preview" className={styles.proofPreview} />
                )}
                <label className={styles.consentRow}>
                  <input
                    type="checkbox"
                    checked={aiConsent}
                    onChange={(event) => setAiConsent(event.target.checked)}
                  />
                  <span>
                    I consent to this proof image or PDF being sent to Google Gemini for form-field extraction.
                    This consent applies only to the uploaded file.
                  </span>
                </label>
                <p className={styles.privacyNote}>
                  <ShieldCheck aria-hidden="true" /> Review all suggestions before saving. Avoid uploading NRIC, card, or full account numbers.
                </p>
                {extractionConfidence !== null && extractionConfidence < 0.7 && (
                  <p className={styles.formWarning} role="status">Needs careful review</p>
                )}
                {extractionWarnings.length > 0 && (
                  <ul className={styles.warningList}>
                    {extractionWarnings.map((warning) => (
                      <li key={warning}>{warning.replaceAll("_", " ")}</li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => void extractProof()}
                  disabled={Boolean(busy) || (!file && !proofPath)}
                >
                  {busy === "upload" || busy === "extract" ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
                  {busy === "upload" ? "Uploading…" : busy === "extract" ? "Reading image…" : "Suggest details from image"}
                </button>
              </section>
            )}

            <div className={styles.fieldGrid}>
              <label className={styles.fieldFull}>
                <span>What is this payment for?</span>
                <input
                  id={nameInputId}
                  className={aiFields.has("name") ? styles.aiSuggested : undefined}
                  value={fields.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  placeholder="e.g. Motorcycle financing"
                  maxLength={120}
                  required
                  autoComplete="off"
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && <small className={styles.fieldError}>{fieldErrors.name}</small>}
              </label>

              <label className={styles.fieldFull}>
                <span>Category</span>
                <select
                  className={aiFields.has("category") ? styles.aiSuggested : undefined}
                  value={fields.category}
                  onChange={(event) => updateField("category", event.target.value as CommitmentCategory)}
                >
                  {categoryOptions.map((category) => (
                    <option value={category} key={category}>{commitmentCategoryLabels[category]}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>Amount (RM)</span>
                <div className={styles.moneyInput}>
                  <span aria-hidden="true">RM</span>
                  <input
                    className={aiFields.has("amount") ? styles.aiSuggested : undefined}
                    value={fields.amount}
                    onChange={(event) => updateField("amount", event.target.value)}
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    max="10000000"
                    step="0.01"
                    placeholder="0.00"
                    required
                    aria-invalid={Boolean(fieldErrors.amount)}
                  />
                </div>
                {fieldErrors.amount && <small className={styles.fieldError}>{fieldErrors.amount}</small>}
              </label>

              <label>
                <span>Next payment date</span>
                <input
                  className={aiFields.has("dueDate") ? styles.aiSuggested : undefined}
                  value={fields.dueDate}
                  onChange={(event) => updateField("dueDate", event.target.value)}
                  type="date"
                  min="2000-01-01"
                  max="2100-12-31"
                  required
                  aria-invalid={Boolean(fieldErrors.dueDate)}
                />
                {fieldErrors.dueDate && <small className={styles.fieldError}>{fieldErrors.dueDate}</small>}
              </label>

              <label className={styles.fieldFull}>
                <span>How often do you pay it?</span>
                <select
                  className={aiFields.has("frequency") ? styles.aiSuggested : undefined}
                  value={fields.frequency}
                  onChange={(event) => updateField("frequency", event.target.value as CommitmentFrequency)}
                >
                  {frequencyOptions.map((frequency) => (
                    <option value={frequency} key={frequency}>{commitmentFrequencyLabels[frequency]}</option>
                  ))}
                </select>
              </label>

              <label className={`${styles.checkRow} ${styles.fieldFull}`}>
                <input
                  type="checkbox"
                  checked={fields.amountIsEstimate}
                  onChange={(event) => updateField("amountIsEstimate", event.target.checked)}
                />
                <span><strong>This amount is an estimate</strong><small>Useful for changing bills such as electricity or water.</small></span>
              </label>

              <label className={styles.fieldFull}>
                <span>Notes <small>Optional</small></span>
                <textarea
                  value={fields.notes}
                  onChange={(event) => updateField("notes", event.target.value)}
                  placeholder="Only add details that help you recognise this payment."
                  maxLength={500}
                  rows={3}
                />
              </label>
            </div>

            {isPastDate && (
              <p className={styles.dateWarning} role="status">
                This date has passed. The payment will appear as overdue until you mark it paid.
              </p>
            )}
            {notice && <p className={styles.formNotice} role="status">{notice}</p>}
            {error && <p className={styles.formError} role="alert">{error}</p>}
          </div>

          <footer className={styles.formFooter}>
            <button type="button" className={styles.cancelButton} onClick={() => closeForm(false)} disabled={Boolean(busy)}>
              Cancel
            </button>
            <button type="submit" className={styles.primaryButton} disabled={Boolean(busy)}>
              {busy === "save" || busy === "upload" ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}
              {busy === "save" ? "Saving…" : commitment ? "Save changes" : "Add commitment"}
            </button>
          </footer>
        </form>
    </section>
  );
}
