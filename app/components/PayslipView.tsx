"use client";

import { useState } from "react";
import { Download, FileText, Loader2, ShieldCheck } from "lucide-react";

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

export default function PayslipView({ lang, onUnauthorized }: { lang: "BM" | "EN"; onUnauthorized?: () => void }) {
  const [month, setMonth] = useState(currentMonth);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setDownloading(true);
    setError("");
    try {
      const response = await fetch(`/api/payslip?month=${encodeURIComponent(month)}`, { cache: "no-store" });
      if (response.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        throw new Error(body.error ?? "Unable to generate income summary");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `personal-income-summary-${month}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate income summary");
    } finally {
      setDownloading(false);
    }
  }

  return <div className="mx-auto max-w-3xl space-y-6">
    <section className="passport-card rounded-xl p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <div className="grid size-12 shrink-0 place-items-center rounded-full border border-brand-gold/50 bg-brand-navy text-brand-gold"><FileText className="size-6" /></div>
        <div>
          <p className="text-xs font-mono font-semibold uppercase tracking-widest text-brand-gold">{lang === "BM" ? "Ringkasan pendapatan" : "Income summary"}</p>
          <h1 className="mt-1 font-official text-2xl font-bold text-brand-navy">{lang === "BM" ? "Slip Pendapatan" : "Payslip"}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-brand-navy/65">{lang === "BM" ? "Muat turun ringkasan PDF berdasarkan rekod pendapatan yang anda simpan." : "Download a PDF summary based on the income records you have saved."}</p>
        </div>
      </div>
    </section>

    <section className="rounded-xl border border-brand-gold/20 bg-white/90 p-5 shadow-sm sm:p-7">
      <div className="rounded-lg border border-brand-amber/30 bg-brand-amber/10 p-4 text-xs leading-5 text-brand-navy/75">
        <div className="flex items-center gap-2 font-bold text-brand-navy"><ShieldCheck className="size-4 text-brand-amber" />{lang === "BM" ? "Rekod peribadi" : "Personal record"}</div>
        <p className="mt-1">{lang === "BM" ? "Dokumen ini bukan slip gaji majikan, bukti pekerjaan, dokumen cukai, atau keputusan kredit." : "This is not an employer-issued payslip, proof of employment, tax document, or credit decision."}</p>
      </div>
      <label className="mt-6 block max-w-xs text-xs font-bold uppercase tracking-wider text-brand-navy/70"><span>{lang === "BM" ? "Bulan laporan" : "Reporting month"}</span><input type="month" value={month} max={currentMonth()} onChange={(event) => setMonth(event.target.value)} className="mt-2 w-full rounded-lg border border-brand-gold/30 bg-white px-3 py-2.5 text-sm font-normal text-brand-navy outline-none focus:border-brand-gold focus:ring-1 focus:ring-brand-gold" /></label>
      {error && <p className="mt-4 text-xs text-brand-red" role="alert">{error}</p>}
      <button type="button" onClick={() => void download()} disabled={downloading || !month} className="mt-6 inline-flex items-center gap-2 rounded-lg border border-brand-gold/40 bg-brand-navy px-5 py-3 text-xs font-bold uppercase tracking-wider text-brand-gold shadow transition hover:bg-brand-navy/95 disabled:cursor-not-allowed disabled:opacity-60">{downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{downloading ? (lang === "BM" ? "Menjana PDF..." : "Generating PDF...") : (lang === "BM" ? "Muat turun PDF" : "Download PDF")}</button>
    </section>
  </div>;
}
