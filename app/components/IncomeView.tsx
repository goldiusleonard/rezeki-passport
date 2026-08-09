"use client";

/* eslint-disable @next/next/no-img-element */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  CircleAlert,
  Coins,
  FileImage,
  FileCheck2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { VISION_CONSENT_POLICY_VERSION } from "@/config/vision-consent";
import type { SourceType, UserProfile } from "../types";

type IncomeApiRecord = {
  income_id: string;
  user_id: string;
  occurred_on: string;
  amount: number | string;
  source_type: SourceType;
  description: string | null;
  proof_image_path: string | null;
  proof_signed_url?: string | null;
  ai_extracted: boolean;
  confidence: number | string | null;
  proof_integrity_status:
    "basic_checks_passed" | "needs_review" | "unavailable" | "not_applicable";
  proof_integrity_signals: string[];
  possible_duplicate_of: string | null;
  statement_verified?: boolean;
  created_at: string;
};

type IncomeRecord = Omit<IncomeApiRecord, "amount" | "confidence"> & {
  amount: number;
  confidence: number | null;
};

type ExtractionResponse = {
  kind: "income";
  prefill: Partial<
    Pick<IncomeRecord, "occurred_on" | "amount" | "source_type" | "description">
  >;
  confidence: number;
  integrity: {
    status: "basic_checks_passed" | "needs_review" | "unavailable";
    signals: string[];
  };
  warnings: string[];
  document_verification: {
    status: "accepted" | "rejected";
    rejection_reasons: Array<
      | "unsupported_document_type"
      | "document_not_in_user_name"
      | "user_name_not_visible"
      | "document_unreadable"
    >;
  };
};

type StatementVerificationResponse = {
  period_start: string | null;
  period_end: string | null;
  matched_income_count: number;
  unmatched_income_count: number;
  // Legacy hidden reconciliation panel fields.
  credited_income_total: number | null;
  recorded_income_total: number | null;
  difference: number;
  confidence: number;
  warnings: string[];
  document_verification: ExtractionResponse["document_verification"];
  status:
    "matched" | "mismatch" | "needs_review" | "rejected" | "difference_found";
  incoming_total: number | null;
  ledger_total: number;
  statement_count: number;
};

function rejectionReason(
  reason: ExtractionResponse["document_verification"]["rejection_reasons"][number],
  lang: "BM" | "EN",
) {
  const messages = {
    unsupported_document_type: {
      EN: "The image is not an income proof document.",
      BM: "Imej ini bukan dokumen bukti pendapatan.",
    },
    document_not_in_user_name: {
      EN: "The document is not under your name.",
      BM: "Dokumen ini bukan atas nama anda.",
    },
    user_name_not_visible: {
      EN: "Your full name is not visible on the document.",
      BM: "Nama penuh anda tidak kelihatan pada dokumen.",
    },
    document_unreadable: {
      EN: "The document is unreadable. Upload a clearer image.",
      BM: "Dokumen tidak dapat dibaca. Muat naik imej yang lebih jelas.",
    },
  };
  return messages[reason][lang];
}

type FormFields = {
  occurred_on: string;
  amount: string;
  source_type: SourceType;
  description: string;
};

interface IncomeViewProps {
  user: UserProfile;
  lang: "BM" | "EN";
  showUploadDirectly?: boolean;
  onUploadCompleted?: () => void;
}

const sourceLabels: Record<SourceType, Record<"BM" | "EN", string>> = {
  gig_platform: { BM: "Platform gig", EN: "Gig platform" },
  duitnow_qr_sale: { BM: "Jualan DuitNow QR", EN: "DuitNow QR sale" },
  bank_transfer: { BM: "Pindahan bank", EN: "Bank transfer" },
  e_wallet: { BM: "E-dompet", EN: "E-wallet" },
  cash: { BM: "Tunai", EN: "Cash" },
};

const today = new Date().toISOString().slice(0, 10);
const initialFields: FormFields = {
  occurred_on: today,
  amount: "",
  source_type: "gig_platform",
  description: "",
};

function readError(payload: unknown, fallback: string): string {
  return payload &&
    typeof payload === "object" &&
    "error" in payload &&
    typeof payload.error === "string"
    ? payload.error
    : fallback;
}

function normaliseRecord(record: IncomeApiRecord): IncomeRecord {
  return {
    ...record,
    amount: Number(record.amount),
    confidence: record.confidence == null ? null : Number(record.confidence),
  };
}

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
  }).format(value);
}

function dateLabel(value: string, lang: "BM" | "EN") {
  return new Intl.DateTimeFormat(lang === "BM" ? "ms-MY" : "en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function monthLabel(value: string, lang: "BM" | "EN") {
  return new Intl.DateTimeFormat(lang === "BM" ? "ms-MY" : "en-MY", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}-01T00:00:00`));
}

function verificationStatus(record: IncomeRecord, lang: "BM" | "EN") {
  if (record.source_type === "cash") {
    return {
      label: lang === "BM" ? "Tunai belum disahkan" : "Unverified cash",
      className: "border-brand-amber/30 bg-brand-amber/10 text-brand-amber",
    };
  }
  if (!record.ai_extracted || record.confidence === null) {
    return {
      label: lang === "BM" ? "Belum disahkan" : "Unverified",
      className: "border-brand-navy/15 bg-brand-navy/5 text-brand-navy/70",
    };
  }

  const percent = Math.round(record.confidence * 100);
  return record.confidence >= 0.7
    ? {
        label:
          lang === "BM"
            ? `Keyakinan pengekstrakan ${percent}%`
            : `Extraction confidence ${percent}%`,
        className: "border-brand-green/30 bg-brand-green/10 text-brand-green",
      }
    : {
        label:
          lang === "BM"
            ? `Pengekstrakan perlu semakan ${percent}%`
            : `Extraction needs review ${percent}%`,
        className: "border-brand-amber/30 bg-brand-amber/10 text-brand-amber",
      };
}

function integrityStatus(
  integrity: {
    status:
      "basic_checks_passed" | "needs_review" | "unavailable" | "not_applicable";
    signals: string[];
  },
  lang: "BM" | "EN",
) {
  if (integrity.status === "not_applicable") return null;
  if (integrity.status === "basic_checks_passed") {
    return {
      label:
        lang === "BM"
          ? "Semakan integriti asas lulus"
          : "Basic integrity checks passed",
      className: "border-brand-green/30 bg-brand-green/10 text-brand-green",
    };
  }
  if (integrity.status === "needs_review") {
    return {
      label:
        lang === "BM" ? "Integriti perlu semakan" : "Integrity needs review",
      className: "border-brand-amber/30 bg-brand-amber/10 text-brand-amber",
    };
  }
  return {
    label:
      lang === "BM" ? "Integriti tidak dapat dinilai" : "Integrity unavailable",
    className: "border-brand-navy/15 bg-brand-navy/5 text-brand-navy/70",
  };
}

async function fetchIncomeRecords(): Promise<IncomeRecord[]> {
  const response = await fetch("/api/income", { cache: "no-store" });
  const payload = (await response.json()) as {
    income?: IncomeApiRecord[];
    error?: string;
  };
  if (!response.ok)
    throw new Error(payload.error ?? "Unable to load income history");
  return (payload.income ?? []).map(normaliseRecord);
}

export default function IncomeView({
  lang,
  showUploadDirectly = false,
  onUploadCompleted,
}: IncomeViewProps) {
  const [records, setRecords] = useState<IncomeRecord[]>([]);
  const [isAdding, setIsAdding] = useState(showUploadDirectly);
  const [entryMode, setEntryMode] = useState<"proof" | "cash">("proof");
  const [fields, setFields] = useState<FormFields>(initialFields);
  const [aiLockedFields, setAiLockedFields] = useState<Array<keyof FormFields>>([]);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [evidencePath, setEvidencePath] = useState<string | null>(null);
  const [aiConsent, setAiConsent] = useState(false);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [integrity, setIntegrity] = useState<
    ExtractionResponse["integrity"] | null
  >(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [month, setMonth] = useState("all");
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pendingEvidenceRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showDuplicateProofAlert, setShowDuplicateProofAlert] = useState(false);
  const [statementFiles, setStatementFiles] = useState<File[]>([]);
  const [statementConsent, setStatementConsent] = useState(false);
  const [statementResult, setStatementResult] =
    useState<StatementVerificationResponse | null>(null);
  const [reconcilingStatement, setReconcilingStatement] = useState(false);
  const statementInputRef = useRef<HTMLInputElement>(null);
  // Kept for the legacy, hidden reconciliation panel below.
  const statementFile = statementFiles[0] ?? null;
  const statementBusy = reconcilingStatement;
  const chooseStatement = chooseStatementFile;
  const reconcileStatement = verifyStatement;

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      setRecords(await fetchIncomeRecords());
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load income history",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchIncomeRecords()
      .then((income) => {
        if (cancelled) return;
        setRecords(income);
        setError("");
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load income history",
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function updateField<Key extends keyof FormFields>(
    key: Key,
    value: FormFields[Key],
  ) {
    setFields((current) => ({ ...current, [key]: value }));
    setError("");
  }

  async function deletePendingEvidence(path: string) {
    await fetch("/api/evidence/upload", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evidence_path: path }),
      keepalive: true,
    }).catch(() => undefined);
  }

  async function discardProof() {
    const pendingPath = pendingEvidenceRef.current;
    pendingEvidenceRef.current = null;
    if (pendingPath) await deletePendingEvidence(pendingPath);
    setEvidencePath(null);
    setFile(null);
    setConfidence(null);
    setIntegrity(null);
    setWarnings([]);
    setAiLockedFields([]);
    setAiConsent(false);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function changeEntryMode(mode: "proof" | "cash") {
    setEntryMode(mode);
    setError("");
    setNotice("");
    setShowDuplicateProofAlert(false);
    setAiLockedFields([]);
    if (mode === "cash") {
      void discardProof();
      setFields((current) => ({ ...current, source_type: "cash" }));
    } else {
      setFields((current) => ({
        ...current,
        source_type:
          current.source_type === "cash" ? "gig_platform" : current.source_type,
      }));
    }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setError("");
    setNotice("");
    if (!selected) return;
    if (
      !["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(
        selected.type,
      )
    ) {
      setError(
        lang === "BM"
          ? "Sila pilih fail bukti PNG, JPG, WEBP atau PDF."
          : "Choose a PNG, JPG, WEBP, or PDF proof file.",
      );
      event.target.value = "";
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setError(
        lang === "BM"
          ? "Fail bukti mestilah 10 MB atau lebih kecil."
          : "Proof files must be 10 MB or smaller.",
      );
      event.target.value = "";
      return;
    }
    if (pendingEvidenceRef.current) {
      void deletePendingEvidence(pendingEvidenceRef.current);
      pendingEvidenceRef.current = null;
    }
    setEvidencePath(null);
    setConfidence(null);
    setIntegrity(null);
    setWarnings([]);
    setFile(selected);
    setPreviewUrl(
      selected.type === "application/pdf"
        ? null
        : URL.createObjectURL(selected),
    );
  }

  function chooseStatementFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    setError("");
    setStatementResult(null);
    if (selected.length === 0) return;
    if (statementFiles.length + selected.length > 8) {
      setError(
        lang === "BM"
          ? "Pilih maksimum lapan penyata."
          : "Choose at most eight statements.",
      );
      event.target.value = "";
      return;
    }
    if (
      selected.some(
        (file) =>
          ![
            "image/png",
            "image/jpeg",
            "image/webp",
            "application/pdf",
          ].includes(file.type),
      )
    ) {
      setError(
        lang === "BM"
          ? "Sila pilih penyata bank PNG, JPG, WEBP atau PDF."
          : "Choose a PNG, JPG, WEBP, or PDF bank statement.",
      );
      event.target.value = "";
      return;
    }
    if (selected.some((file) => file.size > 10 * 1024 * 1024)) {
      setError(
        lang === "BM"
          ? "Setiap penyata mestilah 10 MB atau lebih kecil."
          : "Each statement must be 10 MB or smaller.",
      );
      event.target.value = "";
      return;
    }
    setStatementFiles((current) => {
      const existing = new Set(
        current.map((file) => `${file.name}:${file.size}:${file.lastModified}`),
      );
      const additions = selected.filter((file) => {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      return [...current, ...additions];
    });
    // Allow another statement to be chosen one at a time without clearing the queue.
    event.target.value = "";
  }

  function removeStatementFile(fileToRemove: File) {
    setStatementFiles((current) =>
      current.filter(
        (file) =>
          !(
            file.name === fileToRemove.name &&
            file.size === fileToRemove.size &&
            file.lastModified === fileToRemove.lastModified
          ),
      ),
    );
    setStatementResult(null);
    setError("");
  }

  async function verifyStatement() {
    if (statementFiles.length === 0) {
      setError(
        lang === "BM"
          ? "Pilih sekurang-kurangnya satu penyata bank atau e-dompet dahulu."
          : "Choose at least one bank or e-wallet statement first.",
      );
      return;
    }
    if (!statementConsent) {
      setError(
        lang === "BM"
          ? "Sahkan persetujuan AI sebelum menyemak penyata."
          : "Confirm AI consent before checking the statement.",
      );
      return;
    }
    setReconcilingStatement(true);
    setError("");
    setStatementResult(null);
    let uploadedPaths: string[] = [];
    try {
      uploadedPaths = await Promise.all(
        statementFiles.map(async (statementFile) => {
          const uploadForm = new FormData();
          uploadForm.set("file", statementFile);
          const uploadResponse = await fetch("/api/evidence/upload", {
            method: "POST",
            body: uploadForm,
          });
          const uploadPayload = (await uploadResponse.json()) as {
            evidence_path?: string;
            error?: string;
          };
          if (!uploadResponse.ok || !uploadPayload.evidence_path)
            throw new Error(
              readError(uploadPayload, "Unable to upload a statement"),
            );
          return uploadPayload.evidence_path;
        }),
      );
      const response = await fetch("/api/income/statement-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evidence_paths: uploadedPaths,
          consent_confirmed: true,
          consent_policy_version: VISION_CONSENT_POLICY_VERSION,
        }),
      });
      const payload = (await response.json()) as
        StatementVerificationResponse | { error?: string };
      if (!response.ok || !("status" in payload))
        throw new Error(
          readError(payload, "Unable to verify the bank statement"),
        );
      setStatementResult(payload);
      if (payload.status === "rejected") {
        await Promise.all(
          uploadedPaths.map((path) => deletePendingEvidence(path)),
        );
      } else {
        setStatementFiles([]);
        setStatementConsent(false);
        if (statementInputRef.current) statementInputRef.current.value = "";
      }
      if (payload.status === "matched") await loadRecords();
    } catch (statementError) {
      await Promise.all(
        uploadedPaths.map((path) => deletePendingEvidence(path)),
      );
      setError(
        statementError instanceof Error
          ? statementError.message
          : "Unable to verify the bank statement",
      );
    } finally {
      setReconcilingStatement(false);
    }
  }

  async function readProof() {
    if (!file && !evidencePath) {
      setError(
        lang === "BM"
          ? "Pilih imej bukti atau PDF dahulu."
          : "Choose a proof image or PDF first.",
      );
      return;
    }
    if (!aiConsent) {
      setError(
        lang === "BM"
          ? "Sahkan persetujuan AI sebelum membaca imej."
          : "Confirm AI consent before reading the image.",
      );
      return;
    }

    setReading(true);
    setError("");
    try {
      let path = evidencePath;
      if (!path && file) {
        const uploadForm = new FormData();
        uploadForm.set("file", file);
        const uploadResponse = await fetch("/api/evidence/upload", {
          method: "POST",
          body: uploadForm,
        });
        const uploadPayload = (await uploadResponse.json()) as {
          evidence_path?: string;
          error?: string;
        };
        if (!uploadResponse.ok || !uploadPayload.evidence_path) {
          throw new Error(
            readError(uploadPayload, "Unable to upload the proof image"),
          );
        }
        path = uploadPayload.evidence_path;
        pendingEvidenceRef.current = path;
        setEvidencePath(path);
      }
      if (!path) throw new Error("Choose a proof image or PDF first.");

      const extractionResponse = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "income",
          evidence_path: path,
          consent_confirmed: true,
          consent_policy_version: VISION_CONSENT_POLICY_VERSION,
        }),
      });
      const extraction = (await extractionResponse.json()) as
        ExtractionResponse | { error?: string };
      if (!extractionResponse.ok || !("kind" in extraction)) {
        throw new Error(
          readError(extraction, "Unable to read the proof image"),
        );
      }

      if (extraction.document_verification.status === "rejected") {
        setConfidence(null);
        setIntegrity(extraction.integrity);
        setWarnings(extraction.warnings);
        setError(
          extraction.document_verification.rejection_reasons
            .map((reason) => rejectionReason(reason, lang))
            .join(" "),
        );
        return;
      }

      setFields((current) => ({
        occurred_on: extraction.prefill.occurred_on ?? current.occurred_on,
        amount: extraction.prefill.amount?.toString() ?? current.amount,
        source_type: extraction.prefill.source_type ?? current.source_type,
        description: extraction.prefill.description ?? current.description,
      }));
      setAiLockedFields([
        ...(extraction.prefill.occurred_on ? ["occurred_on" as const] : []),
        ...(extraction.prefill.amount ? ["amount" as const] : []),
        ...(extraction.prefill.source_type ? ["source_type" as const] : []),
        ...(extraction.prefill.description ? ["description" as const] : []),
      ]);
      setConfidence(
        extraction.warnings.includes("manual_entry")
          ? null
          : extraction.confidence,
      );
      setIntegrity(extraction.integrity);
      setWarnings(extraction.warnings);
    } catch (readError) {
      const message =
        readError instanceof Error
          ? readError.message
          : "Unable to read the proof image";
      if (message === "This proof image was already submitted") {
        setShowDuplicateProofAlert(true);
      } else {
        setError(message);
      }
    } finally {
      setReading(false);
    }
  }

  async function saveIncome(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(fields.amount);
    if (!fields.occurred_on || !Number.isFinite(amount) || amount <= 0) {
      setError(
        lang === "BM"
          ? "Masukkan tarikh dan jumlah yang sah."
          : "Enter a valid date and amount above RM0.",
      );
      return;
    }
    if (entryMode === "proof" && !evidencePath) {
      setError(
        lang === "BM"
          ? "Baca imej bukti atau PDF sebelum menyimpan."
          : "Read the proof image or PDF before saving.",
      );
      return;
    }
    if (entryMode === "proof" && integrity?.status === "needs_review") {
      setError(
        lang === "BM"
          ? "Bukti ini memerlukan semakan manual dan tidak boleh disimpan."
          : "This proof needs manual review and cannot be saved.",
      );
      return;
    }

    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          occurred_on: fields.occurred_on,
          amount,
          source_type: fields.source_type,
          description: fields.description.trim() || undefined,
          proof_image_path: entryMode === "proof" ? evidencePath : null,
        }),
      });
      const payload = (await response.json()) as
        IncomeRecord | { error?: string };
      if (!response.ok || !("income_id" in payload)) {
        throw new Error(
          readError(payload, "Unable to save this income record"),
        );
      }

      pendingEvidenceRef.current = null;
      setNotice(
        lang === "BM"
          ? "Pendapatan telah disimpan ke dalam sejarah anda."
          : "Income saved to your history.",
      );
      setFields(initialFields);
      setFile(null);
      setPreviewUrl(null);
      setEvidencePath(null);
      setConfidence(null);
      setIntegrity(null);
      setWarnings([]);
      setAiLockedFields([]);
      setAiConsent(false);
      setEntryMode("proof");
      setIsAdding(false);
      onUploadCompleted?.();
      await loadRecords();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save this income record",
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteIncome(record: IncomeRecord) {
    if (record.statement_verified) {
      setError(lang === "BM" ? "Rekod pendapatan yang disahkan oleh penyata tidak boleh dipadam." : "Statement-verified income records cannot be deleted.");
      return;
    }
    const confirmed = window.confirm(
      lang === "BM"
        ? `Padam rekod ${money(record.amount)}?`
        : `Delete the ${money(record.amount)} income record?`,
    );
    if (!confirmed) return;

    setError("");
    const response = await fetch(`/api/income/${record.income_id}`, {
      method: "DELETE",
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(payload.error ?? "Unable to delete this income record");
      return;
    }
    setRecords((current) =>
      current.filter((item) => item.income_id !== record.income_id),
    );
  }

  const months = [
    ...new Set(records.map((record) => record.occurred_on.slice(0, 7))),
  ].sort((a, b) => b.localeCompare(a));
  const filteredRecords =
    month === "all"
      ? records
      : records.filter((record) => record.occurred_on.startsWith(month));
  const groups = [
    ...new Set(filteredRecords.map((record) => record.occurred_on.slice(0, 7))),
  ].map(
    (groupMonth) =>
      [
        groupMonth,
        filteredRecords.filter((record) =>
          record.occurred_on.startsWith(groupMonth),
        ),
      ] as const,
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-official font-bold text-brand-navy">
            <Coins className="size-5 text-brand-gold" />
            {lang === "BM" ? "Pendapatan" : "Income"}
          </h2>
          <p className="mt-1 text-xs font-mono uppercase text-brand-navy/60">
            {lang === "BM"
              ? "Rekod bukti pendapatan"
              : "Income evidence record"}
          </p>
        </div>
        {!isAdding ? (
          <button
            onClick={() => {
              setNotice("");
              setIsAdding(true);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-gold shadow transition hover:bg-brand-navy/95"
          >
            <Plus className="size-4" />
            {lang === "BM" ? "Tambah rekod" : "Add income"}
          </button>
        ) : (
          <button
            onClick={() => {
              void discardProof();
              setIsAdding(false);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-brand-gold/30 bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy shadow-sm transition hover:border-brand-gold"
          >
            <ArrowLeft className="size-4" />
            {lang === "BM" ? "Kembali" : "Back"}
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex gap-2 rounded-xl border border-brand-red/30 bg-brand-red/10 p-4 text-sm text-brand-red"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="flex gap-2 rounded-xl border border-brand-green/30 bg-brand-green/10 p-4 text-sm text-brand-green"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <p>{notice}</p>
        </div>
      )}

      {isAdding ? (
        <form onSubmit={saveIncome} className="mx-auto max-w-3xl space-y-5">
          <section className="passport-card rounded-xl p-5 sm:p-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-brand-navy">
              {lang === "BM" ? "1. Pilih jenis rekod" : "1. Choose entry type"}
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => changeEntryMode("proof")}
                className={`rounded-xl border p-4 text-left transition ${entryMode === "proof" ? "border-brand-gold bg-brand-gold/10 ring-1 ring-brand-gold/30" : "border-brand-gold/20 bg-white hover:border-brand-gold/50"}`}
              >
                <UploadCloud className="size-5 text-brand-gold" />
                <strong className="mt-3 block text-sm text-brand-navy">
                  {lang === "BM" ? "Fail bukti" : "Proof file"}
                </strong>
                <span className="mt-1 block text-xs leading-5 text-brand-navy/60">
                  {lang === "BM"
                    ? "Payout, resit DuitNow, pindahan bank atau penyata bank."
                    : "Payout, DuitNow receipt, bank transfer, or bank statement."}
                </span>
              </button>
              <button
                type="button"
                onClick={() => changeEntryMode("cash")}
                className={`rounded-xl border p-4 text-left transition ${entryMode === "cash" ? "border-brand-gold bg-brand-gold/10 ring-1 ring-brand-gold/30" : "border-brand-gold/20 bg-white hover:border-brand-gold/50"}`}
              >
                <Camera className="size-5 text-brand-gold" />
                <strong className="mt-3 block text-sm text-brand-navy">
                  {lang === "BM" ? "Rekod tunai" : "Manual cash entry"}
                </strong>
                <span className="mt-1 block text-xs leading-5 text-brand-navy/60">
                  {lang === "BM"
                    ? "Disimpan sebagai rekod belum disahkan."
                    : "Saved as an unverified income record."}
                </span>
              </button>
            </div>
          </section>

          {entryMode === "proof" && (
            <section className="passport-card rounded-xl p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <FileImage className="mt-0.5 size-5 text-brand-gold" />
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-brand-navy">
                    {lang === "BM"
                      ? "2. Baca fail bukti"
                      : "2. Read proof file"}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-brand-navy/60">
                    PNG, JPG, WEBP atau PDF, maksimum 10 MB. Semak semua
                    cadangan sebelum menyimpan.
                  </p>
                </div>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_170px]">
                <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-brand-gold/35 bg-brand-paper/35 p-4 text-center transition hover:border-brand-gold">
                  <UploadCloud className="size-7 text-brand-gold" />
                  <strong className="mt-3 text-sm text-brand-navy">
                    {file
                      ? file.name
                      : lang === "BM"
                        ? "Pilih fail bukti"
                        : "Choose proof file"}
                  </strong>
                  <span className="mt-1 text-xs text-brand-navy/60">
                    {lang === "BM" ? "Kamera atau fail" : "Camera or file"}
                  </span>
                  <input
                    ref={fileInputRef}
                    className="sr-only"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={chooseFile}
                  />
                </label>
                <div className="grid min-h-40 place-items-center overflow-hidden rounded-xl border border-brand-gold/20 bg-brand-paper/40 text-brand-navy/50">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Selected proof preview"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="text-center">
                      <ImageIcon className="mx-auto size-6" />
                      <span className="mt-2 block text-xs">
                        {lang === "BM" ? "Pratonton" : "Preview"}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-brand-gold/15 bg-white/70 p-3 text-xs leading-5 text-brand-navy/75">
                <input
                  className="mt-0.5"
                  type="checkbox"
                  checked={aiConsent}
                  onChange={(event) => setAiConsent(event.target.checked)}
                />
                <span>
                  {lang === "BM"
                    ? "Saya bersetuju imej bukti atau PDF ini dihantar ke Google Gemini untuk pengekstrakan medan borang bagi fail ini sahaja."
                    : "I consent to this proof image or PDF being sent to Google Gemini for form-field extraction. This consent applies only to this file."}
                </span>
              </label>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void readProof()}
                  disabled={reading || (!file && !evidencePath)}
                  className="flex items-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-gold shadow disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {reading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  {reading
                    ? lang === "BM"
                      ? "Membaca imej…"
                      : "Reading image…"
                    : lang === "BM"
                      ? "Baca bukti"
                      : "Read proof"}
                </button>
                {evidencePath && (
                  <span className="rounded-full border border-brand-teal/20 bg-brand-teal/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-brand-teal">
                    {lang === "BM" ? "Bukti dimuat naik" : "Proof uploaded"}
                  </span>
                )}
                {confidence !== null && (
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${confidence >= 0.7 ? "border-brand-green/30 bg-brand-green/10 text-brand-green" : "border-brand-amber/30 bg-brand-amber/10 text-brand-amber"}`}
                  >
                    {lang === "BM"
                      ? `Keyakinan pengekstrakan ${Math.round(confidence * 100)}%`
                      : `Extraction confidence ${Math.round(confidence * 100)}%`}
                  </span>
                )}
                {integrity &&
                  (() => {
                    const status = integrityStatus(integrity, lang);
                    return (
                      status && (
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${status.className}`}
                        >
                          {status.label}
                        </span>
                      )
                    );
                  })()}
              </div>
              {warnings.includes("manual_entry") && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-brand-amber">
                  <AlertTriangle className="size-4" />
                  {lang === "BM"
                    ? "Imej tidak dapat dibaca dengan yakin. Masukkan dan semak butiran secara manual."
                    : "We could not confidently read this proof. Enter and check the details manually."}
                </p>
              )}
              {warnings.includes("user_name_not_visible_low_confidence") && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-brand-amber">
                  <AlertTriangle className="size-4" />
                  {lang === "BM"
                    ? "Nama anda tidak kelihatan pada dokumen ini. Bukti diterima dengan keyakinan rendah; semak semua butiran."
                    : "Your name is not visible on this document. The proof is accepted with low confidence; review every detail."}
                </p>
              )}
              {warnings.includes("amount_exceeds_limit") && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-brand-amber">
                  <AlertTriangle className="size-4" />
                  {lang === "BM"
                    ? "Jumlah memerlukan semakan manual."
                    : "The amount needs a manual check."}
                </p>
              )}
            </section>
          )}

          <section className="passport-card rounded-xl p-5 sm:p-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-brand-navy">
              {entryMode === "proof" ? "3" : "2"}.{" "}
              {lang === "BM" ? "Semak dan simpan" : "Check and save"}
            </h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>{lang === "BM" ? "Tarikh diterima" : "Received on"}</span>
                <input
                  type="date"
                  value={fields.occurred_on}
                  onChange={(event) =>
                    updateField("occurred_on", event.target.value)
                  }
                  className="rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-sm font-normal"
                  required
                  disabled={entryMode === "proof" && aiLockedFields.includes("occurred_on")}
                />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>{lang === "BM" ? "Jumlah (MYR)" : "Amount (MYR)"}</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={fields.amount}
                  onChange={(event) =>
                    updateField("amount", event.target.value)
                  }
                  placeholder="0.00"
                  className="rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-sm font-normal"
                  required
                  disabled={entryMode === "proof" && aiLockedFields.includes("amount")}
                />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>
                  {lang === "BM" ? "Sumber pendapatan" : "Income source"}
                </span>
                <select
                  value={fields.source_type}
                  onChange={(event) =>
                    updateField("source_type", event.target.value as SourceType)
                  }
                  disabled={entryMode === "cash" || (entryMode === "proof" && aiLockedFields.includes("source_type"))}
                  className="rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-sm font-normal disabled:cursor-not-allowed disabled:bg-brand-paper"
                >
                  <option value="gig_platform">
                    {sourceLabels.gig_platform[lang]}
                  </option>
                  <option value="duitnow_qr_sale">
                    {sourceLabels.duitnow_qr_sale[lang]}
                  </option>
                  <option value="bank_transfer">
                    {sourceLabels.bank_transfer[lang]}
                  </option>
                  <option value="e_wallet">
                    {sourceLabels.e_wallet[lang]}
                  </option>
                  <option value="cash">{sourceLabels.cash[lang]}</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>
                  {lang === "BM" ? "Penerangan" : "Description"}{" "}
                  <em className="font-normal text-brand-navy/50">
                    ({lang === "BM" ? "pilihan" : "optional"})
                  </em>
                </span>
                <input
                  value={fields.description}
                  onChange={(event) =>
                    updateField("description", event.target.value)
                  }
                  maxLength={500}
                  placeholder={
                    lang === "BM"
                      ? "cth. Payout penghantaran"
                      : "e.g. Delivery payout"
                  }
                  className="rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-sm font-normal"
                  disabled={entryMode === "proof" && aiLockedFields.includes("description")}
                />
              </label>
            </div>
            <div className="mt-6 flex flex-col-reverse justify-between gap-3 border-t border-brand-gold/15 pt-5 sm:flex-row sm:items-center">
              <p className="max-w-lg text-[11px] leading-5 text-brand-navy/60">
                {lang === "BM"
                  ? "Keyakinan pengekstrakan mengukur kebolehbacaan medan. Semakan integriti asas hanya menanda risiko visual dan tidak membuktikan imej atau transaksi itu tulen."
                  : "Extraction confidence measures field readability. Basic integrity checks only flag visual risks; they do not prove an image or transaction is genuine."}
              </p>
              <button
                type="submit"
                disabled={saving}
                className="flex shrink-0 items-center justify-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-gold shadow disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ShieldCheck className="size-4" />
                )}
                {saving
                  ? lang === "BM"
                    ? "Menyimpan…"
                    : "Saving…"
                  : lang === "BM"
                    ? "Simpan pendapatan"
                    : "Save income"}
              </button>
            </div>
          </section>
        </form>
      ) : (
        <>
          <section className="hidden">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex gap-3">
                <FileText className="mt-0.5 size-5 shrink-0 text-brand-gold" />
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-brand-navy">
                    {lang === "BM"
                      ? "Semak dengan penyata bank"
                      : "Check against a bank statement"}
                  </h3>
                  <p className="mt-1 max-w-2xl text-xs leading-5 text-brand-navy/60">
                    {lang === "BM"
                      ? "Kami jumlahkan transaksi kredit bagi tempoh penyata dan bandingkan dengan rekod pendapatan anda. Penyata sementara dipadam selepas semakan."
                      : "We total credit transactions for the statement period and compare them with your income records. The temporary statement is deleted after the check."}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>
                  {lang === "BM"
                    ? "Penyata bank (PNG, JPG, WEBP atau PDF)"
                    : "Bank statement (PNG, JPG, WEBP, or PDF)"}
                </span>
                <input
                  ref={statementInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={chooseStatement}
                  className="block w-full rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-xs font-normal file:mr-3 file:rounded file:border-0 file:bg-brand-paper file:px-2 file:py-1 file:text-xs file:font-semibold file:text-brand-navy"
                />
              </label>
              <button
                type="button"
                onClick={() => void reconcileStatement()}
                disabled={statementBusy || !statementFile}
                className="flex items-center justify-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-gold shadow disabled:cursor-not-allowed disabled:opacity-50"
              >
                {statementBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ShieldCheck className="size-4" />
                )}
                {statementBusy
                  ? lang === "BM"
                    ? "Menyemak…"
                    : "Checking…"
                  : lang === "BM"
                    ? "Semak jumlah"
                    : "Check tally"}
              </button>
            </div>
            <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-brand-gold/15 bg-white/70 p-3 text-xs leading-5 text-brand-navy/75">
              <input
                className="mt-0.5"
                type="checkbox"
                checked={statementConsent}
                onChange={(event) => setStatementConsent(event.target.checked)}
              />
              <span>
                {lang === "BM"
                  ? "Saya bersetuju penyata bank ini dihantar ke Google Gemini untuk mengira jumlah kredit dan membandingkannya dengan rekod pendapatan saya. Fail ini dipadam selepas semakan."
                  : "I consent to this bank statement being sent to Google Gemini to total credits and compare them with my income records. The file is deleted after the check."}
              </span>
            </label>
            {statementResult && (
              <div
                className={`mt-4 rounded-xl border p-4 text-sm ${statementResult.status === "matched" ? "border-brand-green/30 bg-brand-green/10 text-brand-green" : statementResult.status === "difference_found" ? "border-brand-amber/30 bg-brand-amber/10 text-brand-navy" : "border-brand-red/30 bg-brand-red/10 text-brand-red"}`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {statementResult.status === "matched" ? (
                    <CheckCircle2 className="size-4" />
                  ) : (
                    <AlertTriangle className="size-4" />
                  )}
                  {statementResult.status === "matched"
                    ? lang === "BM"
                      ? "Jumlah sepadan"
                      : "Tally matched"
                    : statementResult.status === "difference_found"
                      ? lang === "BM"
                        ? "Perbezaan ditemui"
                        : "Difference found"
                      : lang === "BM"
                        ? "Semakan manual diperlukan"
                        : "Manual review needed"}
                </div>
                {statementResult.status === "needs_review" ? (
                  <p className="mt-1 text-xs leading-5">
                    {lang === "BM"
                      ? "Kami tidak dapat mengesahkan penyata atau tempohnya. Muat naik penyata yang lebih jelas dan pastikan nama anda kelihatan."
                      : "We could not verify the statement or its period. Upload a clearer statement with your name visible."}
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                    <span>
                      {lang === "BM" ? "Tempoh" : "Period"}:{" "}
                      <strong>
                        {statementResult.period_start &&
                        statementResult.period_end
                          ? `${dateLabel(statementResult.period_start, lang)} – ${dateLabel(statementResult.period_end, lang)}`
                          : "—"}
                      </strong>
                    </span>
                    <span>
                      {lang === "BM" ? "Kredit penyata" : "Statement credits"}:{" "}
                      <strong>
                        {money(statementResult.incoming_total ?? 0)}
                      </strong>
                    </span>
                    <span>
                      {lang === "BM" ? "Rekod pendapatan" : "Income records"}:{" "}
                      <strong>{money(statementResult.ledger_total)}</strong>
                    </span>
                    <span className="sm:col-span-3">
                      {lang === "BM" ? "Perbezaan" : "Difference"}:{" "}
                      <strong>
                        {money(Math.abs(statementResult.difference))}
                        {statementResult.difference > 0
                          ? lang === "BM"
                            ? " belum direkodkan"
                            : " not yet recorded"
                          : statementResult.difference < 0
                            ? lang === "BM"
                              ? " melebihi kredit penyata"
                              : " above statement credits"
                            : ""}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>
          <section className="flex flex-col gap-3 rounded-xl border border-brand-gold/20 bg-white/70 p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-navy/60">
              <Calendar className="size-4 text-brand-gold" />
              {lang === "BM" ? "Tapis bulan" : "Filter month"}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setMonth("all")}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${month === "all" ? "border-brand-gold/60 bg-brand-navy text-brand-gold" : "border-brand-gold/15 bg-white text-brand-navy/70"}`}
              >
                {lang === "BM" ? "Semua bulan" : "All months"}
              </button>
              {months.map((item) => (
                <button
                  key={item}
                  onClick={() => setMonth(item)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-semibold ${month === item ? "border-brand-gold/60 bg-brand-navy text-brand-gold" : "border-brand-gold/15 bg-white text-brand-navy/70"}`}
                >
                  {item}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-brand-teal/25 bg-brand-teal/5 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <FileCheck2 className="mt-0.5 size-5 text-brand-teal" />
              <div>
                <h3 className="text-sm font-bold text-brand-navy">
                  {lang === "BM" ? "Sahkan pendapatan" : "Verify income"}
                </h3>
                <p className="mt-1 text-xs leading-5 text-brand-navy/65">
                  {lang === "BM"
                    ? "Muat naik satu atau beberapa penyata bank atau e-dompet. Kami menjumlahkan kredit pendapatan dan membandingkannya dengan rekod pendapatan anda bagi tempoh yang sama."
                    : "Upload one or more bank or e-wallet statements. We match each income credit with an unverified saved income record."}
                </p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>
                  {lang === "BM"
                    ? "Penyata bank atau e-dompet (maksimum 8 fail)"
                    : "Bank or e-wallet statements (up to 8 files)"}
                </span>
                <input
                  ref={statementInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={chooseStatementFile}
                  className="block w-full rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-xs font-normal text-brand-navy file:mr-3 file:rounded file:border-0 file:bg-brand-paper file:px-2 file:py-1 file:text-xs file:font-semibold file:text-brand-navy"
                />
              </label>
              <button
                type="button"
                onClick={() => void verifyStatement()}
                disabled={reconcilingStatement || statementFiles.length === 0}
                className="flex items-center justify-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-gold shadow disabled:cursor-not-allowed disabled:opacity-50"
              >
                {reconcilingStatement ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FileCheck2 className="size-4" />
                )}
                {reconcilingStatement
                  ? lang === "BM"
                    ? "Menyemak…"
                    : "Checking…"
                  : lang === "BM"
                    ? "Sahkan pendapatan"
                    : "Verify income"}
              </button>
            </div>
            {statementFiles.length > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-brand-navy/65">
                  {lang === "BM"
                    ? `${statementFiles.length} fail sedia untuk disahkan`
                    : `${statementFiles.length} file${statementFiles.length === 1 ? "" : "s"} ready to verify`}
                </p>
                <ul className="space-y-1.5">
                  {statementFiles.map((file) => (
                    <li key={`${file.name}:${file.size}:${file.lastModified}`} className="flex items-center justify-between gap-3 rounded-lg border border-brand-gold/15 bg-white/70 px-3 py-2 text-xs text-brand-navy">
                      <span className="min-w-0 truncate">{file.name}</span>
                      <button type="button" onClick={() => removeStatementFile(file)} disabled={reconcilingStatement} className="shrink-0 rounded border border-brand-red/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-brand-red hover:border-brand-red/50 disabled:opacity-50">
                        {lang === "BM" ? "Buang" : "Remove"}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-5 text-brand-navy/75">
              <input
                className="mt-0.5"
                type="checkbox"
                checked={statementConsent}
                onChange={(event) => setStatementConsent(event.target.checked)}
              />
              <span>
                {lang === "BM"
                  ? "Saya bersetuju penyata bank atau e-dompet ini dihantar ke Google Gemini untuk pengiraan kredit pendapatan bagi semakan ini sahaja."
                  : "I consent to these bank or e-wallet statements being sent to Google Gemini to match income credits with my saved income records for this verification only."}
              </span>
            </label>
            {statementResult &&
              (() => {
                const matched = statementResult.status === "matched";
                const review = statementResult.status === "needs_review";
                const rejected = statementResult.status === "rejected";
                const tone = matched
                  ? "border-brand-green/30 bg-brand-green/10 text-brand-green"
                  : review
                    ? "border-brand-amber/30 bg-brand-amber/10 text-brand-amber"
                    : "border-brand-red/30 bg-brand-red/10 text-brand-red";
                const label = matched
                  ? lang === "BM"
                    ? "Jumlah sepadan"
                    : "Totals match"
                  : review
                    ? lang === "BM"
                      ? "Perlu semakan manual"
                      : "Manual review needed"
                    : rejected
                      ? lang === "BM"
                        ? "Penyata ditolak"
                        : "Statement rejected"
                      : lang === "BM"
                        ? "Jumlah tidak sepadan"
                        : "Totals do not match";
                return (
                  <div className={`mt-4 rounded-lg border p-4 ${tone}`}>
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <CheckCircle2 className="size-4" />
                      {label}
                    </div>
                    {statementResult.period_start &&
                      statementResult.period_end && (
                        <p className="mt-1 text-xs">
                          {lang === "BM"
                            ? "Tempoh penyata"
                            : "Statement period"}
                          : {dateLabel(statementResult.period_start, lang)} –{" "}
                          {dateLabel(statementResult.period_end, lang)}
                        </p>
                      )}
                    {statementResult.credited_income_total !== null && (
                      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                        <span>
                          {lang === "BM"
                            ? "Kredit pendapatan penyata"
                            : "Statement income credits"}
                          :{" "}
                          <strong>
                            {money(statementResult.credited_income_total)}
                          </strong>
                        </span>
                        <span>
                          {lang === "BM" ? "Rekod disimpan" : "Saved records"}:{" "}
                          <strong>
                            {statementResult.recorded_income_total === null
                              ? "—"
                              : money(statementResult.recorded_income_total)}
                          </strong>
                        </span>
                        <span>
                          {lang === "BM" ? "Perbezaan" : "Difference"}:{" "}
                          <strong>
                            {statementResult.difference === null
                              ? "—"
                              : money(Math.abs(statementResult.difference))}
                          </strong>
                        </span>
                      </div>
                    )}
                    {(statementResult.warnings ?? []).includes(
                      "user_name_not_visible_low_confidence",
                    ) && (
                      <p className="mt-3 text-xs">
                        {lang === "BM"
                          ? "Nama anda tidak kelihatan pada penyata; keputusan ini memerlukan semakan manual."
                          : "Your name is not visible on the statement; this result needs manual review."}
                      </p>
                    )}
                  </div>
                );
              })()}
          </section>

          {loading ? (
            <div className="py-16 text-center text-xs font-mono uppercase tracking-wider text-brand-navy/50">
              {lang === "BM" ? "Memuatkan sejarah…" : "Loading history…"}
            </div>
          ) : records.length === 0 ? (
            <section className="passport-card rounded-xl p-10 text-center">
              <Coins className="mx-auto size-8 text-brand-gold" />
              <h3 className="mt-4 font-official text-lg font-bold text-brand-navy">
                {lang === "BM"
                  ? "Rekod pendapatan anda bermula di sini"
                  : "Your income record starts here"}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-brand-navy/60">
                {lang === "BM"
                  ? "Tambah bukti payout atau rekod tunai pertama anda."
                  : "Add a payout proof or your first manual cash record."}
              </p>
              <button
                onClick={() => setIsAdding(true)}
                className="mt-5 rounded-lg bg-brand-gold px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-navy"
              >
                {lang === "BM" ? "Tambah pendapatan" : "Add income"}
              </button>
            </section>
          ) : (
            <div className="space-y-5">
              {groups.map(([groupMonth, groupRecords]) => {
                const subtotal = groupRecords.reduce(
                  (total, record) => total + record.amount,
                  0,
                );
                return (
                  <section
                    key={groupMonth}
                    className="overflow-hidden rounded-xl border border-brand-gold/25 bg-white/80 shadow-sm"
                  >
                    <div className="flex items-center justify-between bg-brand-navy px-4 py-3 text-white">
                      <div>
                        <h3 className="font-official text-sm font-bold tracking-wider text-brand-gold">
                          {monthLabel(groupMonth, lang)}
                        </h3>
                        <p className="mt-0.5 text-[10px] font-mono text-white/60">
                          {groupRecords.length}{" "}
                          {lang === "BM" ? "rekod" : "record"}
                          {groupRecords.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <strong className="font-mono text-sm text-brand-gold">
                        {money(subtotal)}
                      </strong>
                    </div>
                    <div className="divide-y divide-brand-gold/10">
                      {groupRecords.map((record) => {
                        const status = verificationStatus(record, lang);
                        const integrity = integrityStatus(
                          {
                            status: record.proof_integrity_status,
                            signals: record.proof_integrity_signals,
                          },
                          lang,
                        );
                        const isPdf = record.proof_image_path
                          ?.toLowerCase()
                          .endsWith(".pdf");
                        return (
                          <article
                            key={record.income_id}
                            className="flex items-center gap-3 px-4 py-3 text-xs"
                          >
                            <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded border border-brand-gold/20 bg-brand-paper/50 text-brand-navy/40">
                              {record.proof_signed_url && !isPdf ? (
                                <img
                                  src={record.proof_signed_url}
                                  alt={`Proof for ${money(record.amount)}`}
                                  className="size-full object-cover"
                                />
                              ) : (
                                <FileImage className="size-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <strong className="truncate text-brand-navy">
                                  {record.description ||
                                    sourceLabels[record.source_type][lang]}
                                </strong>
                                <span className="rounded-full border border-brand-gold/20 bg-brand-gold/5 px-1.5 py-0.5 text-[9px] font-semibold text-brand-navy/70">
                                  {sourceLabels[record.source_type][lang]}
                                </span>
                                {record.statement_verified && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-brand-green/30 bg-brand-green/10 px-1.5 py-0.5 text-[9px] font-semibold text-brand-green">
                                    <CheckCircle2 className="size-3" />
                                    {lang === "BM"
                                      ? "Disahkan oleh penyata"
                                      : "Statement verified"}
                                  </span>
                                )}
                                <span
                                  className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${status.className}`}
                                >
                                  {status.label}
                                </span>
                                {integrity && (
                                  <span
                                    className={`rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${integrity.className}`}
                                  >
                                    {integrity.label}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-[10px] text-brand-navy/55">
                                {dateLabel(record.occurred_on, lang)} ·{" "}
                                {record.proof_image_path
                                  ? lang === "BM"
                                    ? "Bukti dilampirkan"
                                    : "Proof attached"
                                  : lang === "BM"
                                    ? "Rekod manual"
                                    : "Manual entry"}
                              </p>
                            </div>
                            <strong className="shrink-0 font-mono text-sm text-brand-navy">
                              {money(record.amount)}
                            </strong>
                            <button
                              onClick={() => void deleteIncome(record)}
                              disabled={record.statement_verified}
                              title={record.statement_verified ? (lang === "BM" ? "Rekod disahkan tidak boleh dipadam" : "Verified records cannot be deleted") : undefined}
                              className="rounded p-1.5 text-brand-navy/40 transition hover:bg-brand-red/5 hover:text-brand-red disabled:cursor-not-allowed disabled:opacity-30"
                              aria-label={record.statement_verified ? (lang === "BM" ? `Rekod disahkan ${money(record.amount)}` : `Verified ${money(record.amount)} record`) : `Delete ${money(record.amount)}`}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
      {showDuplicateProofAlert && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-brand-navy/60 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="duplicate-proof-title"
          aria-describedby="duplicate-proof-description"
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-brand-red bg-white p-6 text-brand-navy shadow-2xl">
            <div className="flex items-start gap-4">
              <div className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-red/10 text-brand-red">
                <CircleAlert className="size-6" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="duplicate-proof-title"
                  className="font-official text-lg font-bold text-brand-navy"
                >
                  {lang === "BM"
                    ? "Bukti ini telah dihantar"
                    : "This proof was already submitted"}
                </h2>
                <p
                  id="duplicate-proof-description"
                  className="mt-2 text-sm leading-6 text-brand-navy/70"
                >
                  {lang === "BM"
                    ? "Imej yang sama sudah digunakan dalam rekod pendapatan anda. Tiada rekod baharu telah disimpan."
                    : "This exact image is already attached to an income record. No new record has been saved."}
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowDuplicateProofAlert(false)}
                className="rounded-lg border border-brand-navy/20 px-4 py-2.5 text-xs font-semibold text-brand-navy transition hover:border-brand-navy/40"
              >
                {lang === "BM" ? "Kembali ke borang" : "Back to form"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void discardProof();
                  setShowDuplicateProofAlert(false);
                }}
                className="rounded-lg bg-brand-red px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow transition hover:bg-brand-red/90"
              >
                {lang === "BM" ? "Pilih imej lain" : "Choose another image"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
