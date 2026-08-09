/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertCircle, AlertTriangle, BriefcaseBusiness, CheckCircle2, Fingerprint, Languages, Mail, MapPin, Save, Target, Trash2, UserRound } from "lucide-react";
import { UserProfile } from "../types";
import KycVerification from "./KycVerification";

interface ApiProfile {
  id: string;
  name: string;
  language: "BM" | "EN";
  location: string | null;
  work_types: string[];
  goal: string | null;
  created_at: string;
}

interface ProfileViewProps {
  user: UserProfile;
  lang: "BM" | "EN";
  onProfileUpdated: (user: UserProfile) => void;
  onUnauthorized?: () => void;
  onLogout: () => void;
}

const workTypeOptions = [
  { id: "e-hailing rider", bm: "Penunggang E-Hailing", en: "E-Hailing Rider" },
  { id: "food delivery", bm: "Penghantar Makanan", en: "Food Delivery" },
  { id: "weekend seller", bm: "Peniaga Hujung Minggu", en: "Weekend Seller" },
  { id: "freelance", bm: "Pekerja Bebas / Freelance", en: "Freelancer" },
  { id: "other", bm: "Lain-lain", en: "Other" },
];

function initialForm(user: UserProfile) {
  return {
    name: user.name,
    language: user.preferred_language,
    location: "",
    workTypes: user.work_types,
    goal: user.goal,
  };
}

export default function ProfileView({ user, lang, onProfileUpdated, onUnauthorized, onLogout }: ProfileViewProps) {
  const [form, setForm] = useState(() => initialForm(user));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/profile", { cache: "no-store" });
        const data = await response.json() as ApiProfile & { error?: string };
        if (!response.ok) {
          if (response.status === 401) {
            onUnauthorized?.();
            return;
          }
          throw new Error(data.error || "Unable to load profile");
        }
        if (!cancelled) {
          setForm({
            name: data.name,
            language: data.language,
            location: data.location ?? "",
            workTypes: data.work_types ?? [],
            goal: data.goal ?? "",
          });
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load profile");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadProfile();
    return () => { cancelled = true; };
  }, [onUnauthorized, user.user_id]);

  const toggleWorkType = (workType: string) => {
    setSaved(false);
    setForm((current) => ({
      ...current,
      workTypes: current.workTypes.includes(workType)
        ? current.workTypes.filter((item) => item !== workType)
        : [...current.workTypes, workType],
    }));
  };

  const handleDeleteAllData = async () => {
    const requiredPhrase = lang === "BM" ? "PADAM" : "DELETE";
    if (deleteConfirmationText.trim().toUpperCase() !== requiredPhrase) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch("/api/profile/data", { method: "DELETE" });
      const data = await response.json() as { error?: string };
      if (!response.ok) {
        if (response.status === 401) { onUnauthorized?.(); return; }
        throw new Error(data.error ?? "Unable to delete data");
      }
      setShowDeleteModal(false);
      onLogout();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Unable to delete data");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: form.language,
          location: form.location.trim() || null,
          work_types: form.workTypes,
          goal: form.goal.trim() || null,
        }),
      });
      const data = await response.json() as ApiProfile & { error?: string };
      if (!response.ok) {
        if (response.status === 401) {
          onUnauthorized?.();
          return;
        }
        throw new Error(data.error || "Unable to save profile");
      }

      setForm({
        name: data.name,
        language: data.language,
        location: data.location ?? "",
        workTypes: data.work_types ?? [],
        goal: data.goal ?? "",
      });
      onProfileUpdated({
        ...user,
        name: data.name,
        work_types: data.work_types ?? [],
        preferred_language: data.language,
        goal: data.goal ?? "",
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save profile");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <span className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-brand-gold border-t-transparent" />
        <span className="text-xs font-semibold text-brand-navy/60 font-mono">
          {lang === "BM" ? "Memuatkan profil..." : "Loading profile..."}
        </span>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <section className="passport-card rounded-xl p-6 sm:p-8 relative overflow-hidden">
        <div className="absolute -right-5 -top-5 size-32 rounded-full bg-brand-gold/10" />
        <div className="relative flex items-start gap-4">
          <div className="size-12 rounded-full bg-brand-navy text-brand-gold border border-brand-gold/50 flex items-center justify-center shrink-0">
            <UserRound className="size-6" />
          </div>
          <div>
            <p className="text-xs font-mono font-semibold tracking-widest uppercase text-brand-gold">
              {lang === "BM" ? "Identiti Pasport" : "Passport Identity"}
            </p>
            <h1 className="mt-1 text-2xl font-official font-bold text-brand-navy">
              {lang === "BM" ? "Profil Saya" : "My Profile"}
            </h1>
            <p className="mt-2 text-sm text-brand-navy/65 max-w-xl">
              {lang === "BM"
                ? "Kemas kini maklumat yang digunakan untuk membina rekod kewangan anda."
                : "Update the details used to build your financial record."}
            </p>
          </div>
        </div>
      </section>

      <KycVerification lang={lang} onUnauthorized={onUnauthorized} />

      <section className="rounded-xl border border-brand-gold/20 bg-white/90 shadow-sm p-5 sm:p-7">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6 text-xs">
          <div className="rounded-lg border border-brand-gold/15 bg-brand-paper/40 p-3 flex items-center gap-2.5">
            <Mail className="size-4 text-brand-gold" />
            <div className="min-w-0"><p className="text-brand-navy/50">{lang === "BM" ? "E-mel akaun" : "Account email"}</p><p className="font-mono font-semibold truncate">{user.email}</p></div>
          </div>
          <div className="rounded-lg border border-brand-gold/15 bg-brand-paper/40 p-3 flex items-center gap-2.5">
            <Fingerprint className="size-4 text-brand-gold" />
            <div className="min-w-0"><p className="text-brand-navy/50">REZ-ID</p><p className="font-mono font-semibold truncate">{user.user_id}</p></div>
          </div>
        </div>

        {error && (
          <div className="mb-5 flex items-start gap-2 rounded-lg border border-brand-red/30 bg-brand-red/10 p-3 text-xs text-brand-red" role="alert">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {saved && (
          <div className="mb-5 flex items-center gap-2 rounded-lg border border-brand-green/30 bg-brand-green/10 p-3 text-xs text-brand-green" role="status">
            <CheckCircle2 className="size-4" />
            {lang === "BM" ? "Profil berjaya dikemas kini." : "Your profile has been updated."}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-brand-navy/70 mb-1.5">{lang === "BM" ? "Nama penuh" : "Full name"}</label>
            <input value={form.name} readOnly aria-readonly="true" className="w-full cursor-not-allowed px-3 py-2.5 rounded-lg border border-brand-gold/20 bg-brand-paper/50 text-sm text-brand-navy/70 outline-none" />
            <p className="mt-1.5 text-[11px] text-brand-navy/50">{lang === "BM" ? "Nama dikunci untuk semakan dokumen." : "Your name is locked for document verification."}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy/70 mb-1.5"><MapPin className="size-3.5 text-brand-gold" />{lang === "BM" ? "Lokasi" : "Location"}</label>
              <input value={form.location} onChange={(event) => { setSaved(false); setForm({ ...form, location: event.target.value }); }} maxLength={120} placeholder={lang === "BM" ? "Contoh: Kota Kinabalu" : "e.g. Kota Kinabalu"} className="w-full px-3 py-2.5 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold" />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy/70 mb-1.5"><Languages className="size-3.5 text-brand-gold" />{lang === "BM" ? "Bahasa pilihan" : "Preferred language"}</label>
              <select value={form.language} onChange={(event) => { setSaved(false); setForm({ ...form, language: event.target.value as "BM" | "EN" }); }} className="w-full px-3 py-2.5 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold">
                <option value="BM">Bahasa Melayu</option>
                <option value="EN">English</option>
              </select>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy/70 mb-2"><BriefcaseBusiness className="size-3.5 text-brand-gold" />{lang === "BM" ? "Jenis kerja gig" : "Gig work types"}</label>
            <div className="flex flex-wrap gap-2">
              {workTypeOptions.map((option) => {
                const selected = form.workTypes.includes(option.id);
                return <button key={option.id} type="button" onClick={() => toggleWorkType(option.id)} className={`px-3 py-2 rounded-full text-xs font-medium border transition-colors ${selected ? "bg-brand-navy text-brand-gold border-brand-gold/70" : "bg-white text-brand-navy/70 border-brand-gold/25 hover:border-brand-gold"}`}>{lang === "BM" ? option.bm : option.en}</button>;
              })}
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy/70 mb-1.5"><Target className="size-3.5 text-brand-gold" />{lang === "BM" ? "Matlamat kewangan" : "Financial goal"}</label>
            <textarea value={form.goal} onChange={(event) => { setSaved(false); setForm({ ...form, goal: event.target.value }); }} maxLength={500} rows={3} placeholder={lang === "BM" ? "Contoh: Mohon sewa rumah" : "e.g. Apply for a house rental"} className="w-full px-3 py-2.5 rounded-lg border border-brand-gold/30 bg-white text-sm text-brand-navy outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold resize-y" />
          </div>

          <div className="pt-2 flex justify-end">
            <button type="submit" disabled={saving} className="px-5 py-3 rounded-lg bg-brand-navy text-brand-gold border border-brand-gold/40 hover:bg-brand-navy/95 disabled:opacity-60 font-bold uppercase tracking-wider text-xs transition-colors flex items-center gap-2 shadow">
              {saving ? <span className="inline-block animate-spin rounded-full size-4 border-2 border-brand-gold border-t-transparent" /> : <Save className="size-4" />}
              {lang === "BM" ? "Simpan profil" : "Save profile"}
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4 rounded-xl border border-red-200 bg-red-50/70 p-5 shadow-sm sm:p-7">
        <h2 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-brand-red"><Trash2 className="size-4" />{lang === "BM" ? "Zon Sensitif Keselamatan" : "Privacy & Data Wiping"}</h2>
        <p className="text-xs leading-relaxed text-brand-navy/70">{lang === "BM" ? "Padam rekod pendapatan, komitmen, pautan pasport dan lampiran bukti anda secara kekal. Profil dan akses akaun anda akan kekal supaya anda boleh mula semula." : "Permanently delete your income records, commitments, passport links, and proof attachments. Your profile and account access remain so you can start again."}</p>
        <button type="button" onClick={() => { setDeleteError(null); setDeleteConfirmationText(""); setShowDeleteModal(true); }} className="w-full rounded-lg border border-red-200 py-2 text-xs font-bold uppercase tracking-wider text-brand-red transition-colors hover:bg-brand-red/10" id="wipe-all-data-btn">{lang === "BM" ? "Padam Semua Data Saya" : "Delete All My Data"}</button>
      </section>

      {showDeleteModal && <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm"><div className="w-full max-w-md space-y-5 rounded-xl border-2 border-brand-red bg-white p-6 text-brand-navy shadow-2xl"><div className="flex items-start gap-3"><div className="grid size-10 shrink-0 place-items-center rounded-full bg-red-100 text-brand-red"><AlertTriangle className="size-5" /></div><div><h2 className="font-official text-base font-bold uppercase">{lang === "BM" ? "Amaran: Padam Keseluruhan Data" : "Warning: Permanent Data Wipe"}</h2><p className="mt-1 text-xs text-brand-navy/60">{lang === "BM" ? "Tindakan ini tidak boleh diundur." : "This action cannot be undone."}</p></div></div>{deleteError && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-brand-red" role="alert">{deleteError}</p>}<div><label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-brand-navy/70">{lang === "BM" ? "Taip PADAM untuk sahkan:" : "Type DELETE to confirm:"}</label><input value={deleteConfirmationText} onChange={(event) => setDeleteConfirmationText(event.target.value)} placeholder={lang === "BM" ? "PADAM" : "DELETE"} className="w-full rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-mono text-sm uppercase text-brand-red outline-none focus:border-brand-red" /></div><div className="flex gap-3"><button type="button" onClick={() => setShowDeleteModal(false)} disabled={isDeleting} className="flex-1 rounded-lg border border-brand-navy/20 py-2.5 text-xs font-semibold">{lang === "BM" ? "Batal" : "Cancel"}</button><button type="button" onClick={handleDeleteAllData} disabled={isDeleting || deleteConfirmationText.trim().toUpperCase() !== (lang === "BM" ? "PADAM" : "DELETE")} className="flex-1 rounded-lg bg-brand-red py-2.5 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50">{isDeleting ? (lang === "BM" ? "Memadam..." : "Wiping...") : (lang === "BM" ? "Sahkan Padam" : "Confirm Delete")}</button></div></div></div>}
    </div>
  );
}
