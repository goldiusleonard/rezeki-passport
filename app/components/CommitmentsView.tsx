/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2, FileCheck2, FileImage, Loader2, Pencil, Plus, ReceiptText, Trash2, WalletCards } from "lucide-react";
import { VISION_CONSENT_POLICY_VERSION } from "@/config/vision-consent";
import {
  commitmentsResponseSchema,
  type Commitment,
  type CommitmentCategory,
  type CommitmentFrequency,
  type CommitmentOccurrence,
} from "@/contracts";
import {
  commitmentCategoryLabels,
  commitmentFrequencyLabels,
  monthlyCommitmentAmount,
  normaliseCommitmentCategory,
} from "@/lib/commitments";

type CommitmentsViewProps = {
  lang: "BM" | "EN";
  onSessionExpired: () => void;
};

type FormValues = {
  name: string;
  category: CommitmentCategory;
  amount: string;
  dueDate: string;
  frequency: Exclude<CommitmentFrequency, "none">;
  tenureMonths: string;
  amountIsEstimate: boolean;
  notes: string;
};

type StatementVerificationResult = {
  period_start: string | null;
  period_end: string | null;
  debited_commitment_total: number | null;
  recorded_commitment_total: number | null;
  difference: number | null;
  status: "matched" | "mismatch" | "needs_review" | "rejected";
  warnings: string[];
};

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

const frequencyOptions: Array<Exclude<CommitmentFrequency, "none">> = [
  "weekly",
  "fortnightly",
  "monthly",
  "quarterly",
  "yearly",
];

function emptyForm(): FormValues {
  return {
    name: "",
    category: "housing",
    amount: "",
    dueDate: new Date().toISOString().slice(0, 10),
    frequency: "monthly",
    tenureMonths: "",
    amountIsEstimate: false,
    notes: "",
  };
}

function formFromCommitment(commitment: Commitment): FormValues {
  const frequency = commitment.frequency === "none" || !commitment.frequency
    ? "monthly"
    : commitment.frequency;
  return {
    name: commitment.name,
    category: normaliseCommitmentCategory(commitment.category),
    amount: String(Number(commitment.amount)),
    dueDate: commitment.due_date,
    frequency,
    tenureMonths: commitment.tenure_months ? String(commitment.tenure_months) : "",
    amountIsEstimate: commitment.amount_is_estimate,
    notes: commitment.notes ?? "",
  };
}

function money(amount: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

async function errorMessage(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

function statementDate(value: string, lang: "BM" | "EN") {
  return new Intl.DateTimeFormat(lang === "BM" ? "ms-MY" : "en-MY", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function StatementResult({ result, lang }: { result: StatementVerificationResult; lang: "BM" | "EN" }) {
  const matched = result.status === "matched";
  const review = result.status === "needs_review";
  const tone = matched ? "border-brand-green/30 bg-brand-green/10 text-brand-green" : review ? "border-brand-amber/30 bg-brand-amber/10 text-brand-amber" : "border-brand-red/30 bg-brand-red/10 text-brand-red";
  const label = matched ? (lang === "BM" ? "Jumlah sepadan" : "Totals match") : review ? (lang === "BM" ? "Perlu semakan manual" : "Manual review needed") : result.status === "rejected" ? (lang === "BM" ? "Penyata ditolak" : "Statement rejected") : (lang === "BM" ? "Jumlah tidak sepadan" : "Totals do not match");
  return (
    <div className={`mt-4 rounded-lg border p-4 ${tone}`}>
      <div className="flex items-center gap-2 text-sm font-bold"><CheckCircle2 className="size-4" />{label}</div>
      {result.period_start && result.period_end && <p className="mt-1 text-xs">{lang === "BM" ? "Tempoh penyata" : "Statement period"}: {statementDate(result.period_start, lang)} – {statementDate(result.period_end, lang)}</p>}
      {result.debited_commitment_total !== null && <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
        <span>{lang === "BM" ? "Debit komitmen penyata" : "Statement commitment debits"}: <strong>{money(result.debited_commitment_total)}</strong></span>
        <span>{lang === "BM" ? "Profil disimpan" : "Saved profile"}: <strong>{result.recorded_commitment_total === null ? "—" : money(result.recorded_commitment_total)}</strong></span>
        <span>{lang === "BM" ? "Perbezaan" : "Difference"}: <strong>{result.difference === null ? "—" : money(Math.abs(result.difference))}</strong></span>
      </div>}
      {(result.warnings ?? []).includes("user_name_not_visible_low_confidence") && <p className="mt-3 text-xs">{lang === "BM" ? "Nama anda tidak kelihatan pada penyata; keputusan ini memerlukan semakan manual." : "Your name is not visible on the statement; this result needs manual review."}</p>}
    </div>
  );
}

export default function CommitmentsView({ lang, onSessionExpired }: CommitmentsViewProps) {
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [occurrences, setOccurrences] = useState<CommitmentOccurrence[]>([]);
  const [monthlyTotal, setMonthlyTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editing, setEditing] = useState<Commitment | null>(null);
  const [entryMode, setEntryMode] = useState<"proof" | "manual">("proof");
  const [form, setForm] = useState<FormValues>(emptyForm);
  const [aiLockedFields, setAiLockedFields] = useState<Array<"name" | "category" | "amount" | "dueDate" | "frequency">>([]);
  const commitmentProofInputRef = useRef<HTMLInputElement>(null);
  const [commitmentProofFile, setCommitmentProofFile] = useState<File | null>(null);
  const [commitmentProofPath, setCommitmentProofPath] = useState<string | null>(null);
  const [commitmentProofConsent, setCommitmentProofConsent] = useState(false);
  const [commitmentProofRead, setCommitmentProofRead] = useState(false);
  const [readingCommitmentProof, setReadingCommitmentProof] = useState(false);
  const [createRequestId, setCreateRequestId] = useState("");
  const statementInputRef = useRef<HTMLInputElement>(null);
  const [statementFiles, setStatementFiles] = useState<File[]>([]);
  const [statementConsent, setStatementConsent] = useState(false);
  const [verifyingStatement, setVerifyingStatement] = useState(false);
  const [statementResult, setStatementResult] = useState<StatementVerificationResult | null>(null);
  const [paymentFiles, setPaymentFiles] = useState<Record<string, File | undefined>>({});
  const [paymentConsent, setPaymentConsent] = useState<Record<string, boolean>>({});
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);

  const copy = lang === "BM" ? {
    add: "TAMBAH KOMITMEN",
    back: "Kembali ke Senarai",
    title: "Komitmen",
    subtitle: "PROFIL KEMAMPUAN BULANAN",
    description: "Simpan komitmen tetap untuk menunjukkan apa yang perlu ditanggung oleh pendapatan anda setiap bulan.",
    total: "Jumlah komitmen bulanan",
    records: "rekod aktif",
    formTitle: "Maklumat komitmen",
    formDescription: "Tambahkan butiran dan bukti fail komitmen anda.",
    name: "Nama komitmen",
    category: "Kategori",
    amount: "Jumlah setiap kekerapan",
    frequency: "Kekerapan",
    tenure: "Tempoh (bulan, pilihan)",
    estimate: "Jumlah ini ialah anggaran",
    notes: "Nota (pilihan)",
    cancel: "Batal",
    save: "Simpan Komitmen",
    update: "Kemas Kini Komitmen",
    delete: "Padam",
    edit: "Edit",
    monthlyEquivalent: "Anggaran bulanan",
    noCommitments: "Belum ada komitmen tetap direkodkan.",
    noCommitmentsHint: "Tambah sewa, ansuran kereta, PTPTN, BNPL atau komitmen tetap lain.",
    deletePrompt: "Padam komitmen ini? Tindakan ini tidak boleh dibatalkan.",
    guideTitle: "Apa yang patut dimasukkan?",
    guide: "Masukkan komitmen tetap seperti sewa rumah, ansuran kenderaan, PTPTN, BNPL, takaful atau sokongan keluarga. Jangan masukkan perbelanjaan harian biasa.",
  } : {
    add: "ADD COMMITMENT",
    back: "Back to list",
    title: "Commitment",
    subtitle: "AFFORDABILITY PROFILE",
    description: "Keep a record of regular commitments to show what your income needs to cover each month.",
    total: "Estimated monthly commitments",
    records: "active records",
    formTitle: "Commitment details",
    formDescription: "Add the commitment details and an optional proof file.",
    name: "Commitment name",
    category: "Category",
    amount: "Amount per frequency",
    frequency: "Frequency",
    tenure: "Tenure (months, optional)",
    estimate: "This amount is an estimate",
    notes: "Notes (optional)",
    cancel: "Cancel",
    save: "Save commitment",
    update: "Update commitment",
    delete: "Delete",
    edit: "Edit",
    monthlyEquivalent: "Monthly equivalent",
    noCommitments: "No regular commitments have been recorded yet.",
    noCommitmentsHint: "Add rent, a vehicle instalment, PTPTN, BNPL, or another regular commitment.",
    deletePrompt: "Delete this commitment? This cannot be undone.",
    guideTitle: "What belongs here?",
    guide: "Add regular commitments such as housing, vehicle instalments, PTPTN, BNPL, takaful, or family support. Everyday spending does not need to be included.",
  };

  const loadCommitments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/commitments", { cache: "no-store" });
      if (response.status === 401) {
        onSessionExpired();
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response, "Unable to load commitments"));
      const data = commitmentsResponseSchema.parse(await response.json());
      setCommitments(data.commitments);
      setOccurrences(data.occurrences);
      setMonthlyTotal(data.monthly_total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load commitments");
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCommitments();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCommitments]);

  const calculatedMonthly = useMemo(() => monthlyCommitmentAmount({
    amount: Number(form.amount),
    recurring: true,
    frequency: form.frequency,
  }), [form.amount, form.frequency]);

  function closeForm() {
    setIsEditing(false);
    setEditing(null);
    setForm(emptyForm());
    setCreateRequestId("");
    setCommitmentProofFile(null);
    setCommitmentProofPath(null);
    setCommitmentProofConsent(false);
    setCommitmentProofRead(false);
    setAiLockedFields([]);
    if (commitmentProofInputRef.current) commitmentProofInputRef.current.value = "";
    setError("");
  }

  function openCreate() {
    setEditing(null);
    setEntryMode("proof");
    setForm(emptyForm());
    setError("");
    setCreateRequestId(crypto.randomUUID());
    setCommitmentProofFile(null);
    setCommitmentProofPath(null);
    setCommitmentProofConsent(false);
    setCommitmentProofRead(false);
    setAiLockedFields([]);
    setIsEditing(true);
  }

  function openEdit(commitment: Commitment) {
    setEditing(commitment);
    setForm(formFromCommitment(commitment));
    setError("");
    setCommitmentProofFile(null);
    setCommitmentProofPath(commitment.proof_image_path);
    setCommitmentProofConsent(false);
    setCommitmentProofRead(Boolean(commitment.proof_image_path));
    setAiLockedFields([]);
    setIsEditing(true);
  }

  async function saveCommitment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(form.amount);
    const tenure = form.tenureMonths.trim() ? Number(form.tenureMonths) : null;
    if (!form.name.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError(lang === "BM" ? "Masukkan nama dan jumlah yang sah." : "Enter a name and a valid amount.");
      return;
    }
    if (tenure !== null && (!Number.isInteger(tenure) || tenure < 1 || tenure > 600)) {
      setError(lang === "BM" ? "Tempoh mestilah antara 1 hingga 600 bulan." : "Tenure must be between 1 and 600 months.");
      return;
    }
    if (!editing && entryMode === "proof" && !commitmentProofPath) {
      setError(lang === "BM" ? "Muat naik dan baca fail bukti dahulu." : "Upload and read a proof file first.");
      return;
    }
    if (commitmentProofFile && !commitmentProofRead) {
      setError(lang === "BM" ? "Baca fail komitmen dahulu untuk mengisi maklumat yang diperlukan." : "Read the commitment file first to fill in the required details.");
      return;
    }

    setSaving(true);
    setError("");
    const payload = {
      name: form.name.trim(),
      category: form.category,
      amount,
      due_date: form.dueDate,
      frequency: form.frequency,
      tenure_months: tenure,
      amount_is_estimate: form.amountIsEstimate,
      notes: form.notes.trim() || null,
    };

    try {
      const response = await fetch(editing ? `/api/commitments/${editing.commitment_id}` : "/api/commitments", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...payload, proof_image_path: commitmentProofPath, expected_updated_at: editing.updated_at } : {
          ...payload,
          proof_image_path: entryMode === "proof" ? commitmentProofPath : null,
          client_request_id: createRequestId || crypto.randomUUID(),
        }),
      });
      if (response.status === 401) {
        onSessionExpired();
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response, "Unable to save commitment"));
      closeForm();
      await loadCommitments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save commitment");
    } finally {
      setSaving(false);
    }
  }

  async function deleteCommitment(commitment: Commitment) {
    if (!window.confirm(copy.deletePrompt)) return;
    setDeletingId(commitment.commitment_id);
    setError("");
    try {
      const response = await fetch(`/api/commitments/${commitment.commitment_id}`, { method: "DELETE" });
      if (response.status === 401) {
        onSessionExpired();
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response, "Unable to delete commitment"));
      await loadCommitments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete commitment");
    } finally {
      setDeletingId(null);
    }
  }

  function chooseCommitmentProof(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) {
      setCommitmentProofFile(null);
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(selected.type) || selected.size > 10 * 1024 * 1024) {
      setError(lang === "BM" ? "Gunakan PNG, JPG, WEBP atau PDF bersaiz 10 MB atau kurang." : "Use a PNG, JPG, WEBP, or PDF file that is 10 MB or smaller.");
      event.target.value = "";
      return;
    }
    setError("");
    setCommitmentProofFile(selected);
    setCommitmentProofConsent(false);
    setCommitmentProofRead(false);
    setAiLockedFields([]);
  }

  async function readCommitmentProof() {
    if (!commitmentProofFile) {
      setError(lang === "BM" ? "Pilih fail komitmen dahulu." : "Choose a commitment file first.");
      return;
    }
    if (!commitmentProofConsent) {
      setError(lang === "BM" ? "Sahkan persetujuan AI untuk membaca fail komitmen." : "Confirm AI consent to read the commitment file.");
      return;
    }

    setReadingCommitmentProof(true);
    setError("");
    try {
      const upload = new FormData();
      upload.append("file", commitmentProofFile);
      const uploadResponse = await fetch("/api/evidence/upload", { method: "POST", body: upload });
      if (uploadResponse.status === 401) {
        onSessionExpired();
        return;
      }
      if (!uploadResponse.ok) throw new Error(await errorMessage(uploadResponse, "Unable to upload commitment proof"));
      const evidencePath = (await uploadResponse.json() as { evidence_path: string }).evidence_path;

      const extractionResponse = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "commitment",
          evidence_path: evidencePath,
          consent_confirmed: true,
          consent_policy_version: VISION_CONSENT_POLICY_VERSION,
        }),
      });
      if (extractionResponse.status === 401) {
        onSessionExpired();
        return;
      }
      if (!extractionResponse.ok) throw new Error(await errorMessage(extractionResponse, "Unable to read commitment file"));
      const extraction = await extractionResponse.json() as {
        prefill?: { name?: string; category?: CommitmentCategory; amount?: number; due_date?: string; recurring?: boolean };
        document_verification?: { status?: string; rejection_reasons?: string[] };
      };
      if (extraction.document_verification?.status === "rejected") {
        await fetch("/api/evidence/upload", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ evidence_path: evidencePath }),
        }).catch(() => undefined);
        throw new Error(extraction.document_verification.rejection_reasons?.join(", ") || "Commitment file was rejected");
      }

      const prefill = extraction.prefill;
      setForm((current) => ({
        ...current,
        ...(prefill?.name ? { name: prefill.name } : {}),
        ...(prefill?.category ? { category: normaliseCommitmentCategory(prefill.category) } : {}),
        ...(prefill?.amount ? { amount: String(prefill.amount) } : {}),
        ...(prefill?.due_date ? { dueDate: prefill.due_date } : {}),
        ...(prefill?.recurring === true ? { frequency: "monthly" } : {}),
      }));
      setAiLockedFields([
        ...(prefill?.name ? ["name" as const] : []),
        ...(prefill?.category ? ["category" as const] : []),
        ...(prefill?.amount ? ["amount" as const] : []),
        ...(prefill?.due_date ? ["dueDate" as const] : []),
        ...(prefill?.recurring === true ? ["frequency" as const] : []),
      ]);
      setCommitmentProofPath(evidencePath);
      setCommitmentProofRead(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read commitment file");
    } finally {
      setReadingCommitmentProof(false);
    }
  }

  function chooseStatementFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 8) {
      setError(lang === "BM" ? "Pilih maksimum 8 fail penyata." : "Choose up to 8 statement files.");
      return;
    }
    if (files.some((file) => !["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(file.type) || file.size > 10 * 1024 * 1024)) {
      setError(lang === "BM" ? "Gunakan PNG, JPG, WEBP atau PDF bersaiz 10 MB atau kurang." : "Use PNG, JPG, WEBP, or PDF files that are 10 MB or smaller.");
      return;
    }
    setError("");
    setStatementResult(null);
    setStatementFiles(files);
  }

  async function verifyCommitmentStatement() {
    if (!statementConsent) {
      setError(lang === "BM" ? "Sahkan persetujuan AI sebelum menyemak penyata." : "Confirm AI consent before checking the statements.");
      return;
    }
    setVerifyingStatement(true);
    setError("");
    setStatementResult(null);
    try {
      const evidencePaths = await Promise.all(statementFiles.map(async (file) => {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch("/api/evidence/upload", { method: "POST", body: form });
        if (!response.ok) throw new Error(await errorMessage(response, "Unable to upload statement"));
        return (await response.json() as { evidence_path: string }).evidence_path;
      }));
      const response = await fetch("/api/commitments/statement-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evidence_paths: evidencePaths, consent_confirmed: true, consent_policy_version: VISION_CONSENT_POLICY_VERSION }),
      });
      if (response.status === 401) {
        onSessionExpired();
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response, "Unable to read commitment statement"));
      setStatementResult(await response.json() as StatementVerificationResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to read commitment statement");
    } finally {
      setVerifyingStatement(false);
    }
  }

  async function verifyScheduledPayment(occurrence: CommitmentOccurrence) {
    const file = paymentFiles[occurrence.occurrence_id];
    if (!file || !paymentConsent[occurrence.occurrence_id]) {
      setError(lang === "BM" ? "Pilih bukti pembayaran dan sahkan persetujuan AI." : "Choose a payment proof and confirm AI consent.");
      return;
    }
    setVerifyingPaymentId(occurrence.occurrence_id);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const upload = await fetch("/api/evidence/upload", { method: "POST", body: form });
      if (!upload.ok) throw new Error(await errorMessage(upload, "Unable to upload payment proof"));
      const evidencePath = (await upload.json() as { evidence_path: string }).evidence_path;
      const response = await fetch(`/api/commitments/${occurrence.commitment_id}/payments`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ due_date: occurrence.due_date, evidence_path: evidencePath, consent_confirmed: true, consent_policy_version: VISION_CONSENT_POLICY_VERSION }),
      });
      if (response.status === 401) { onSessionExpired(); return; }
      const body = await response.json() as { error?: string; accepted?: boolean; verification?: { reason?: string } };
      if (!response.ok) throw new Error(body.error ?? "Unable to verify payment proof");
      if (!body.accepted) throw new Error(body.verification?.reason ?? "The proof was not accepted for this scheduled payment.");
      setPaymentFiles((current) => ({ ...current, [occurrence.occurrence_id]: undefined }));
      await loadCommitments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to verify payment proof");
    } finally {
      setVerifyingPaymentId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-official font-bold text-brand-navy flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-brand-gold" />
            {copy.title}
          </h2>
          <p className="text-xs text-brand-navy/60 font-mono uppercase mt-0.5">{copy.subtitle}</p>
        </div>

        {!isEditing ? (
          <button onClick={openCreate} className="px-4 py-2 bg-brand-navy hover:bg-brand-navy/95 border border-brand-gold/40 text-brand-gold rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all shadow" id="add-commitment-btn">
            <Plus className="w-4 h-4 text-brand-gold" />
            {copy.add}
          </button>
        ) : (
          <button onClick={closeForm} className="px-3 py-1.5 border border-brand-gold/30 hover:border-brand-gold text-brand-navy rounded-lg text-xs font-semibold flex items-center gap-1.5 bg-white transition-all shadow-sm" id="cancel-add-commitment-btn">
            <ArrowLeft className="w-4 h-4" />
            {copy.back}
          </button>
        )}
      </div>

      {isEditing ? (
        <form onSubmit={saveCommitment} className="mx-auto max-w-3xl space-y-5 animate-fade-in" noValidate>
          {!editing && <section className="rounded-xl border border-brand-gold/20 bg-white/95 p-4">
            <h4 className="text-sm font-bold uppercase tracking-wider text-brand-navy">{lang === "BM" ? "1. Pilih jenis rekod" : "1. Choose entry type"}</h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setEntryMode("proof")} className={`rounded-xl border p-4 text-left transition ${entryMode === "proof" ? "border-brand-gold bg-brand-gold/10 ring-1 ring-brand-gold/30" : "border-brand-gold/20 bg-white hover:border-brand-gold/50"}`}>
                <FileImage className="size-5 text-brand-gold" />
                <strong className="mt-3 block text-sm text-brand-navy">{lang === "BM" ? "Fail bukti" : "Proof file"}</strong>
                <span className="mt-1 block text-xs leading-5 text-brand-navy/60">{lang === "BM" ? "Bil, notis komitmen atau dokumen pembayaran berkala." : "A bill, commitment notice, or recurring-payment document."}</span>
              </button>
              <button type="button" onClick={() => { setEntryMode("manual"); setCommitmentProofFile(null); setCommitmentProofPath(null); setCommitmentProofRead(false); }} className={`rounded-xl border p-4 text-left transition ${entryMode === "manual" ? "border-brand-gold bg-brand-gold/10 ring-1 ring-brand-gold/30" : "border-brand-gold/20 bg-white hover:border-brand-gold/50"}`}>
                <ReceiptText className="size-5 text-brand-gold" />
                <strong className="mt-3 block text-sm text-brand-navy">{lang === "BM" ? "Rekod manual" : "Manual entry"}</strong>
                <span className="mt-1 block text-xs leading-5 text-brand-navy/60">{lang === "BM" ? "Masukkan butiran komitmen tanpa dokumen sokongan." : "Enter commitment details without a supporting document."}</span>
              </button>
            </div>
          </section>}
          {!editing && entryMode === "proof" && <section className="rounded-xl border border-brand-gold/20 bg-white/95 p-4">
            <div className="flex items-start gap-3"><FileCheck2 className="mt-0.5 size-5 text-brand-gold" /><div><h4 className="text-sm font-bold uppercase tracking-wider text-brand-navy">{lang === "BM" ? "2. Baca fail bukti" : "2. Read proof file"}</h4><p className="mt-1 text-xs leading-5 text-brand-navy/60">{lang === "BM" ? "PNG, JPG, WEBP atau PDF, maksimum 10 MB. Gemini mengisi medan yang ditemui untuk semakan anda." : "PNG, JPG, WEBP, or PDF up to 10 MB. Gemini fills in any fields it finds for your review."}</p></div></div>
            <label className="mt-4 flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-brand-gold/35 bg-white/70 p-4 text-center transition hover:border-brand-gold"><FileImage className="size-7 text-brand-gold" /><strong className="mt-3 text-sm text-brand-navy">{commitmentProofFile?.name ?? (lang === "BM" ? "Pilih fail bukti" : "Choose proof file")}</strong><span className="mt-1 text-xs text-brand-navy/60">{lang === "BM" ? "Kamera atau fail" : "Camera or file"}</span><input ref={commitmentProofInputRef} id="commitment-proof" className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={chooseCommitmentProof} /></label>
            {commitmentProofFile && <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-brand-gold/15 bg-white/70 p-3 text-xs leading-5 text-brand-navy/75"><input className="mt-0.5" type="checkbox" checked={commitmentProofConsent} onChange={(event) => setCommitmentProofConsent(event.target.checked)} /><span>{lang === "BM" ? "Saya bersetuju bukti ini dihantar ke Google Gemini untuk mengekstrak maklumat komitmen bagi fail ini sahaja." : "I consent to this proof being sent to Google Gemini to extract commitment details for this file only."}</span></label>}
            <div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" onClick={() => void readCommitmentProof()} disabled={readingCommitmentProof || !commitmentProofFile} className="flex items-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-gold shadow disabled:cursor-not-allowed disabled:opacity-50"><FileCheck2 className="size-4" />{readingCommitmentProof ? (lang === "BM" ? "Membaca fail..." : "Reading file...") : (lang === "BM" ? "Baca bukti" : "Read proof")}</button>{commitmentProofRead && <span className="rounded-full border border-brand-green/30 bg-brand-green/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-brand-green">{lang === "BM" ? "Medan diisi AI" : "AI fields filled"}</span>}</div>
          </section>}
          <section className="rounded-xl border border-brand-gold/20 bg-white/95 p-4">
            <h4 className="text-sm font-bold uppercase tracking-wider text-brand-navy">{editing ? copy.formTitle : `${entryMode === "proof" ? "3" : "2"}. ${lang === "BM" ? "Semak dan simpan" : "Check and save"}`}</h4>
            {!editing && entryMode === "proof" && <p className="mt-1 text-xs text-brand-navy/60">{lang === "BM" ? "Semak butiran yang diisi AI sebelum menyimpan." : "Review the AI-filled details before saving."}</p>}
            <div className="mt-4">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-name">{copy.name}</label>
              <input id="commitment-name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} disabled={entryMode === "proof" && aiLockedFields.includes("name")} maxLength={120} className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none disabled:cursor-not-allowed disabled:bg-brand-paper" />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-category">{copy.category}</label>
                <select id="commitment-category" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value as CommitmentCategory }))} disabled={entryMode === "proof" && aiLockedFields.includes("category")} className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none disabled:cursor-not-allowed disabled:bg-brand-paper">
                  {categoryOptions.map((category) => <option key={category} value={category}>{commitmentCategoryLabels[category]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-amount">{copy.amount}</label>
                <div className="relative"><span className="absolute left-3 top-2 font-mono font-bold text-brand-navy/50 text-sm">RM</span><input id="commitment-amount" inputMode="decimal" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} disabled={entryMode === "proof" && aiLockedFields.includes("amount")} className="w-full pl-9 pr-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm font-bold text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none disabled:cursor-not-allowed disabled:bg-brand-paper" /></div>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-frequency">{copy.frequency}</label>
                <select id="commitment-frequency" value={form.frequency} onChange={(event) => setForm((current) => ({ ...current, frequency: event.target.value as FormValues["frequency"] }))} disabled={entryMode === "proof" && aiLockedFields.includes("frequency")} className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none disabled:cursor-not-allowed disabled:bg-brand-paper">
                  {frequencyOptions.map((frequency) => <option key={frequency} value={frequency}>{commitmentFrequencyLabels[frequency]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-tenure">{copy.tenure}</label>
                <input id="commitment-tenure" inputMode="numeric" value={form.tenureMonths} onChange={(event) => setForm((current) => ({ ...current, tenureMonths: event.target.value }))} placeholder="e.g. 60" className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-due-date">{lang === "BM" ? "Tarikh bayaran pertama" : "First payment date"}</label>
                <input id="commitment-due-date" type="date" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} required disabled={entryMode === "proof" && aiLockedFields.includes("dueDate")} className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white font-mono text-sm text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none disabled:cursor-not-allowed disabled:bg-brand-paper" />
              </div>
            </div>
            <div className="my-6 rounded-lg border border-brand-gold/20 bg-brand-paper/30 px-3 py-2 flex items-center justify-between text-xs">
              <span className="font-mono uppercase tracking-wide text-brand-navy/60">{copy.monthlyEquivalent}</span>
              <strong className="font-mono text-brand-navy">{money(calculatedMonthly)}</strong>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70 mb-1" htmlFor="commitment-notes">{copy.notes}</label>
              <textarea id="commitment-notes" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} maxLength={500} rows={3} className="w-full px-3 py-2 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none resize-y" />
            </div>
            {editing && <div className="rounded-lg border border-brand-gold/20 bg-brand-paper/30 p-3">
              <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-brand-navy/70" htmlFor="commitment-proof">
                <FileImage className="size-4 text-brand-gold" />
                {lang === "BM" ? "Muat naik bukti komitmen" : "Upload commitment proof"}
              </label>
              <input ref={commitmentProofInputRef} id="commitment-proof" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={chooseCommitmentProof} className="mt-2 block w-full rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-xs text-brand-navy file:mr-3 file:rounded file:border-0 file:bg-brand-paper file:px-2 file:py-1 file:text-xs file:font-semibold file:text-brand-navy" />
              <p className="mt-2 text-[10px] text-brand-navy/55">{commitmentProofFile?.name ?? (commitmentProofPath ? (lang === "BM" ? "Bukti telah dilampirkan" : "Proof attached") : (lang === "BM" ? "PNG, JPG, WEBP atau PDF, maksimum 10 MB." : "PNG, JPG, WEBP, or PDF, up to 10 MB."))}</p>
              {commitmentProofFile && <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-5 text-brand-navy/75"><input className="mt-0.5" type="checkbox" checked={commitmentProofConsent} onChange={(event) => setCommitmentProofConsent(event.target.checked)} /><span>{lang === "BM" ? "Saya bersetuju bukti ini dihantar ke Google Gemini untuk menyemak dokumen komitmen." : "I consent to this proof being sent to Google Gemini to check the commitment document."}</span></label>}
              {commitmentProofFile && <button type="button" onClick={() => void readCommitmentProof()} disabled={readingCommitmentProof} className="mt-3 flex items-center gap-2 rounded-lg border border-brand-gold/35 bg-white px-3 py-2 text-xs font-bold text-brand-navy disabled:cursor-not-allowed disabled:opacity-50"><FileCheck2 className="size-4 text-brand-gold" />{readingCommitmentProof ? (lang === "BM" ? "Membaca fail…" : "Reading file…") : (lang === "BM" ? "Baca fail & isi maklumat" : "Read file & fill details")}</button>}
              {commitmentProofRead && commitmentProofFile && <p className="mt-2 text-[10px] font-semibold text-brand-green">{lang === "BM" ? "Maklumat yang ditemui telah diisi. Sila semak sebelum menyimpan." : "Found details have been filled in. Review them before saving."}</p>}
            </div>}
          </section>
          {error && <p className="rounded-lg border border-brand-red/30 bg-brand-red/5 px-3 py-2 text-xs text-brand-red" role="alert">{error}</p>}
          <div className="flex gap-3 pt-1"><button type="button" onClick={closeForm} disabled={saving} className="flex-1 py-3 border border-brand-gold/30 hover:bg-brand-paper rounded-lg text-xs font-bold uppercase tracking-wider text-brand-navy transition-all">{copy.cancel}</button><button type="submit" disabled={saving} className="flex-1 py-3 bg-brand-navy hover:bg-brand-navy/95 border border-brand-gold/40 text-brand-gold font-bold uppercase tracking-wider text-xs rounded-lg transition-all shadow flex justify-center items-center gap-1.5 disabled:opacity-60">{saving && <Loader2 className="w-4 h-4 animate-spin" />}{editing ? copy.update : copy.save}</button></div>
        </form>
      ) : (
        <>
          <div className="passport-card rounded-xl p-5 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-brand-gold" />
            <div className="flex items-center justify-between gap-4">
              <div><p className="text-[10px] font-mono uppercase tracking-wider text-brand-navy/60">{copy.total}</p><p className="mt-1 font-mono text-2xl font-bold text-brand-navy">{money(monthlyTotal)}</p></div>
              <div className="size-11 rounded-full bg-brand-gold/10 text-brand-gold flex items-center justify-center"><WalletCards className="size-5" /></div>
            </div>
            <p className="mt-2 text-xs text-brand-navy/60">{commitments.length} {copy.records} · {copy.description}</p>
          </div>

          <section className="rounded-xl border border-brand-teal/25 bg-brand-teal/5 p-5 shadow-sm">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-brand-navy">{lang === "BM" ? "Bayaran berjadual" : "Scheduled payments"}</h3>
              <p className="mt-1 text-xs leading-5 text-brand-navy/65">{lang === "BM" ? "Bayaran belum disahkan dipaparkan dari tarikh bayaran pertama hingga hari ini. Setiap bayaran memerlukan bukti yang disahkan Gemini." : "Unverified payments are shown from the first payment date through today. Every payment requires Gemini-verified proof."}</p>
            </div>
            <div className="grid gap-3">
              {occurrences.length === 0 ? <p className="text-xs text-brand-navy/60">{lang === "BM" ? "Tiada bayaran berjadual dari tarikh bayaran pertama hingga hari ini." : "No payments are scheduled from the first payment date through today."}</p> : occurrences.map((occurrence) => {
                const commitment = commitments.find((item) => item.commitment_id === occurrence.commitment_id);
                const isPaid = Boolean(occurrence.paid_at);
                return <div key={occurrence.occurrence_id} className="rounded-lg border border-brand-gold/20 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold text-brand-navy">{commitment?.name ?? (lang === "BM" ? "Komitmen" : "Commitment")}</p><p className="text-[10px] text-brand-navy/60">{statementDate(occurrence.due_date, lang)} · {money(Number(occurrence.scheduled_amount))}</p></div><span className={`rounded px-2 py-1 text-[10px] font-bold ${isPaid ? "bg-brand-green/10 text-brand-green" : "bg-brand-amber/10 text-brand-amber"}`}>{isPaid ? (lang === "BM" ? "Disahkan" : "Verified") : (lang === "BM" ? "Belum disahkan" : "Unverified")}</span></div>
                  {!isPaid && <div className="mt-3 grid gap-2"><input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(event) => setPaymentFiles((current) => ({ ...current, [occurrence.occurrence_id]: event.target.files?.[0] }))} className="block w-full rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-xs text-brand-navy file:mr-3 file:rounded file:border-0 file:bg-brand-paper file:px-2 file:py-1 file:text-xs file:font-semibold file:text-brand-navy" /><label className="flex items-start gap-2 text-xs text-brand-navy/75"><input type="checkbox" checked={paymentConsent[occurrence.occurrence_id] ?? false} onChange={(event) => setPaymentConsent((current) => ({ ...current, [occurrence.occurrence_id]: event.target.checked }))} />{lang === "BM" ? "Saya bersetuju bukti pembayaran ini dihantar ke Google Gemini untuk semakan." : "I consent to this payment proof being sent to Google Gemini for verification."}</label><button type="button" onClick={() => void verifyScheduledPayment(occurrence)} disabled={verifyingPaymentId === occurrence.occurrence_id} className="w-fit rounded-lg bg-brand-navy px-3 py-2 text-xs font-bold text-brand-gold disabled:opacity-50">{verifyingPaymentId === occurrence.occurrence_id ? (lang === "BM" ? "Menyemak…" : "Checking…") : (lang === "BM" ? "Sahkan bukti" : "Verify proof")}</button></div>}
                </div>;
              })}
            </div>
          </section>

          <section className="hidden rounded-xl border border-brand-teal/25 bg-brand-teal/5 p-5 shadow-sm" aria-hidden="true">
            <div className="flex items-start gap-3">
              <FileCheck2 className="mt-0.5 size-5 text-brand-teal" />
              <div>
                <h3 className="text-sm font-bold text-brand-navy">{lang === "BM" ? "Semakan penyata bulanan (pilihan)" : "Monthly statement reconciliation (optional)"}</h3>
                <p className="mt-1 text-xs leading-5 text-brand-navy/65">{lang === "BM" ? "Semak jumlah debit komitmen pada penyata bank atau e-dompet dengan profil anda. Ini tidak menggantikan bukti bagi setiap bayaran berjadual." : "Compare commitment debits on a bank or e-wallet statement with your profile. This does not replace proof for each scheduled payment."}</p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
                <span>{lang === "BM" ? "Bukti pembayaran bank atau e-dompet (maksimum 8 fail)" : "Bank or e-wallet payment proof (up to 8 files)"}</span>
                <input ref={statementInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={chooseStatementFiles} className="block w-full rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-xs font-normal text-brand-navy file:mr-3 file:rounded file:border-0 file:bg-brand-paper file:px-2 file:py-1 file:text-xs file:font-semibold file:text-brand-navy" />
              </label>
              <button type="button" onClick={() => void verifyCommitmentStatement()} disabled={verifyingStatement || statementFiles.length === 0} className="flex items-center justify-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-brand-gold shadow disabled:cursor-not-allowed disabled:opacity-50">
                {verifyingStatement ? <Loader2 className="size-4 animate-spin" /> : <FileCheck2 className="size-4" />}
                {verifyingStatement ? (lang === "BM" ? "Memuat naik…" : "Uploading…") : (lang === "BM" ? "Muat naik pembayaran" : "Upload payment")}
              </button>
            </div>
            {statementFiles.length > 0 && <p className="mt-2 text-xs text-brand-navy/65">{lang === "BM" ? `${statementFiles.length} fail dipilih:` : `${statementFiles.length} file${statementFiles.length === 1 ? "" : "s"} selected:`} {statementFiles.map((file) => file.name).join(", ")}</p>}
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-5 text-brand-navy/75"><input className="mt-0.5" type="checkbox" checked={statementConsent} onChange={(event) => setStatementConsent(event.target.checked)} /><span>{lang === "BM" ? "Saya bersetuju bukti pembayaran ini dihantar ke Google Gemini untuk semakan ini sahaja." : "I consent to this payment proof being sent to Google Gemini for this check only."}</span></label>
            {statementResult && <StatementResult result={statementResult} lang={lang} />}
          </section>

          {error && <p className="rounded-lg border border-brand-red/30 bg-brand-red/5 px-3 py-2 text-xs text-brand-red" role="alert">{error}</p>}
          {loading ? <div className="py-20 text-center text-xs font-mono text-brand-navy/50"><Loader2 className="size-5 animate-spin mx-auto mb-3 text-brand-gold" />{lang === "BM" ? "Menyemak profil komitmen..." : "Checking commitment profile..."}</div> : commitments.length === 0 ? (
            <div className="passport-card rounded-xl p-8 text-center"><CalendarClock className="size-8 text-brand-gold mx-auto mb-3" /><p className="text-sm font-semibold text-brand-navy">{copy.noCommitments}</p><p className="mt-1 text-xs text-brand-navy/60">{copy.noCommitmentsHint}</p></div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {commitments.map((commitment) => <article key={commitment.commitment_id} className="bg-white rounded-xl border border-brand-gold/20 p-5 shadow-sm hover:border-brand-gold/45 transition-all">
                <div className="flex justify-between items-start gap-3"><div><h3 className="font-semibold text-sm text-brand-navy">{commitment.name}</h3><p className="text-[10px] text-brand-navy/60 mt-1">{commitmentCategoryLabels[commitment.category]}</p></div><div className="flex gap-1"><button onClick={() => openEdit(commitment)} className="p-1.5 rounded border border-brand-gold/20 text-brand-navy/65 hover:text-brand-navy hover:border-brand-gold/50" aria-label={`${copy.edit} ${commitment.name}`}><Pencil className="size-3.5" /></button><button onClick={() => void deleteCommitment(commitment)} disabled={deletingId === commitment.commitment_id} className="p-1.5 rounded border border-brand-red/20 text-brand-red/75 hover:text-brand-red hover:border-brand-red/50 disabled:opacity-50" aria-label={`${copy.delete} ${commitment.name}`}>{deletingId === commitment.commitment_id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}</button></div></div>
                <div className="mt-4 pt-3 border-t border-brand-gold/10 flex items-end justify-between"><div><span className="inline-block px-1.5 py-0.5 rounded bg-brand-gold/10 border border-brand-gold/25 text-[8px] font-bold text-brand-gold/90 font-mono uppercase">{commitmentFrequencyLabels[commitment.frequency ?? "monthly"]}</span>{commitment.tenure_months && <p className="mt-1 text-[10px] text-brand-navy/55">{commitment.tenure_months} {lang === "BM" ? "bulan" : "months"}</p>}</div><div className="text-right"><p className="text-[9px] font-mono uppercase tracking-wide text-brand-navy/50">{copy.monthlyEquivalent}</p><p className="font-mono font-bold text-sm text-brand-navy">{money(monthlyCommitmentAmount(commitment))}</p></div></div>
              </article>)}
            </div>
          )}
          <aside className="passport-card rounded-xl p-5 flex gap-3"><ReceiptText className="size-5 text-brand-gold shrink-0" /><div><h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy/80 font-mono">{copy.guideTitle}</h3><p className="mt-1 text-xs text-brand-navy/60 leading-relaxed">{copy.guide}</p></div></aside>
        </>
      )}
    </div>
  );
}
