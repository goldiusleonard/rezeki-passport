"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Award, CheckCircle, Copy, QrCode, Settings, Share2, Shield, Sparkles } from "lucide-react";
import { TRANSLATIONS } from "../data";
import { MonthlySummaryResponse, UserProfile } from "../types";
import { formatMyrAmount } from "@/lib/format";

interface PassportViewProps {
  user: UserProfile;
  lang: "BM" | "EN";
}

export default function PassportView({ user, lang }: PassportViewProps) {
  const [summary, setSummary] = useState<MonthlySummaryResponse | null>(null);
  const [passportNumber, setPassportNumber] = useState<string | null>(null);
  const [kycVerified, setKycVerified] = useState(false);
  const [includeIncome, setIncludeIncome] = useState(true);
  const [includeBreakdown, setIncludeBreakdown] = useState(true);
  const [includeCommitments, setIncludeCommitments] = useState(true);
  const [includeProofCoverage, setIncludeProofCoverage] = useState(false);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [isGeneratingShare, setIsGeneratingShare] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    let cancelled = false;
    async function loadPassport() {
      try {
        const [summaryResponse, passportResponse, kycResponse] = await Promise.all([
          fetch("/api/summary/monthly?months=6", { cache: "no-store" }),
          fetch("/api/passport/number", { cache: "no-store" }),
          fetch("/api/kyc", { cache: "no-store" }),
        ]);
        if (!summaryResponse.ok || !passportResponse.ok) throw new Error("Unable to load passport data");
        if (!cancelled) {
          setSummary(await summaryResponse.json() as MonthlySummaryResponse);
          setPassportNumber((await passportResponse.json() as { passport_number: string }).passport_number);
          const kyc = await kycResponse.json() as { verification?: { status?: string } | null };
          setKycVerified(kyc.verification?.status === "verified");
        }
      } catch (error) {
        if (!cancelled) setShareError(error instanceof Error ? error.message : "Unable to load passport data");
      }
    }
    void loadPassport();
    return () => { cancelled = true; };
  }, [user.user_id]);

  const handleGenerateShare = async () => {
    setIsGeneratingShare(true);
    setShareError(null);
    try {
      const response = await fetch("/api/passport/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeIncome, includeBreakdown, includeCommitments, includeProofCoverage }),
      });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error ?? "Unable to generate share link");
      setGeneratedUrl(data.url);
      setQrImage(await QRCode.toDataURL(data.url, { width: 256, margin: 1, errorCorrectionLevel: "M", color: { dark: "#16233F", light: "#FFFFFF" } }));
      setCopiedLink(false);
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "Unable to generate share link");
    } finally {
      setIsGeneratingShare(false);
    }
  };

  const handleCopyLink = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setShareError(lang === "BM" ? "Pautan tidak dapat disalin." : "Unable to copy the link.");
    }
  };

  if (!summary || !passportNumber) {
    return <div className="flex flex-col items-center justify-center gap-3 py-20"><span className="inline-block size-8 animate-spin rounded-full border-4 border-brand-gold border-t-transparent" /><span className="font-mono text-xs font-semibold text-brand-navy/60">{lang === "BM" ? "Menghasilkan Pasport Kewangan..." : "Generating Financial Passport..."}</span></div>;
  }

  const proofCoverage = Math.round(summary.totals.proof_coverage * 100);
  const latestCommitmentRate = summary.months.at(-1)?.commitment_paid_rate;
  const commitmentPaidRate = latestCommitmentRate === null || latestCommitmentRate === undefined ? "—" : `${Math.round(latestCommitmentRate * 100)}%`;
  const sources = [...new Set(summary.months.flatMap((month) => Object.entries(month.income_by_source).filter(([, amount]) => Number(amount) > 0).map(([source]) => source)))];

  return <div className="mx-auto max-w-4xl space-y-8">
    <div className="mx-auto max-w-lg space-y-2 text-center"><h1 className="font-mono text-sm font-bold uppercase tracking-widest text-brand-navy/60">{lang === "BM" ? "Pasport Kewangan Gig" : "Gig Financial Passport"}</h1><p className="text-xs leading-relaxed text-brand-navy/70">{lang === "BM" ? "Kongsi ringkasan rekod kewangan anda dengan selamat." : "Share a secure summary of your financial record."}</p></div>
    <div className="grid items-start gap-8 md:grid-cols-2">
      <article className="relative overflow-hidden rounded-2xl border-2 border-brand-gold bg-brand-navy p-6 text-[#EFEAE0] shadow-[0_10px_30px_rgba(22,35,63,0.3)]"><Award className="absolute right-4 top-4 size-7 rotate-12 text-brand-gold" /><div className="border-b border-brand-gold/25 pb-4 text-center"><div className="mx-auto mb-2 grid size-12 place-items-center rounded-full border border-brand-gold text-brand-gold"><Shield className="size-6" /></div><p className="font-official text-sm font-bold tracking-widest text-brand-gold">MALAYSIAN REZEKI PASSPORT</p></div><div className="mt-5 grid grid-cols-2 gap-4 text-xs"><div><p className="font-mono text-[9px] uppercase text-white/50">{lang === "BM" ? "Nama" : "Name"}</p><p className="mt-1 font-semibold uppercase">{user.name}</p></div><div><p className="font-mono text-[9px] uppercase text-white/50">{lang === "BM" ? "No. Pasport" : "Passport No."}</p><p className="mt-1 font-mono font-bold text-brand-gold">{passportNumber}</p></div></div><div className={`mt-4 rounded-lg border px-3 py-2 text-center text-[10px] font-bold uppercase tracking-wider ${kycVerified ? "border-brand-green/50 bg-brand-green/15 text-brand-green" : "border-white/20 bg-white/10 text-white/70"}`}>{lang === "BM" ? "Status KYC: " : "KYC status: "}{kycVerified ? (lang === "BM" ? "Disahkan" : "Verified") : (lang === "BM" ? "Tidak disahkan" : "Not verified")}</div><div className="mt-5 grid grid-cols-2 sm:grid-cols-4 divide-x divide-brand-gold/25 rounded-xl border border-brand-gold/30 p-4 text-center"><Metric label={lang === "BM" ? "Purata hasil" : "Avg payout"} value={`RM ${formatMyrAmount(summary.totals.avg_monthly_income)}`} /><Metric label={lang === "BM" ? "Bulan aktif" : "Active months"} value={String(summary.totals.months_with_records)} /><Metric label={lang === "BM" ? "Liputan bukti" : "Proof coverage"} value={`${proofCoverage}%`} /><Metric label={lang === "BM" ? "Komitmen dibayar" : "Commitments paid"} value={commitmentPaidRate} /></div><div className="mt-5 flex items-center justify-between border-t border-brand-gold/20 pt-4"><div className="rounded-lg bg-white p-2">{qrImage ? <img src={qrImage} alt="Scannable verification QR code" className="size-16" /> : <QrCode className="size-16 text-brand-navy/35" />}</div><p className="max-w-40 text-right text-[9px] leading-relaxed text-white/55">{t.disclaimer}</p></div></article>
      <section className="space-y-5 rounded-xl border border-brand-gold/25 bg-white p-6 shadow-sm"><h2 className="flex items-center gap-1.5 border-b border-brand-gold/10 pb-2 font-mono text-xs font-bold uppercase tracking-wider text-brand-navy/60"><Settings className="size-4 text-brand-gold" />{lang === "BM" ? "Tetapan Pautan Kongsi" : "Passport Privacy & Share Settings"}</h2><ShareOption checked={includeIncome} onChange={setIncludeIncome} title={lang === "BM" ? "Paparkan Purata Pendapatan" : "Include Average Income Amount"} description={lang === "BM" ? "Hanya jumlah purata bulanan dipaparkan" : "Individual transactions stay private"} /><ShareOption checked={includeBreakdown} onChange={setIncludeBreakdown} title={lang === "BM" ? "Paparkan Pecahan Platform" : "Include Platform Breakdown"} description={lang === "BM" ? "Menunjukkan sumber pendapatan" : "Shows income sources"} /><ShareOption checked={includeCommitments} onChange={setIncludeCommitments} title={lang === "BM" ? "Sertakan Rekod Bil Berbayar" : "Include Commitment Paid History"} description={lang === "BM" ? "Membuktikan disiplin pembayaran" : "Shows payment reliability"} /><ShareOption checked={includeProofCoverage} onChange={setIncludeProofCoverage} title={lang === "BM" ? "Paparkan Liputan Bukti" : "Include Proof Coverage"} description={lang === "BM" ? "Tiada imej resit dikongsi" : "Receipt images are never shared"} /><button onClick={handleGenerateShare} disabled={isGeneratingShare} className="flex w-full items-center justify-center gap-2 rounded-lg border border-brand-gold/45 bg-brand-navy py-3 text-xs font-bold uppercase tracking-wider text-brand-gold transition-colors hover:text-white disabled:opacity-60"><Share2 className="size-4" />{isGeneratingShare ? (lang === "BM" ? "Menjana..." : "Generating...") : (lang === "BM" ? "Jana Pautan Pasport" : "Generate Share Link")}</button>{shareError && <p className="text-xs text-brand-red" role="alert">{shareError}</p>}{generatedUrl && <div className="space-y-3 rounded-xl border border-brand-gold/40 bg-brand-gold/10 p-4"><p className="flex items-center gap-1.5 text-xs font-bold text-brand-gold"><Sparkles className="size-4" />{lang === "BM" ? "Pautan Pasport Sedia Dikongsi!" : "Share Link Successfully Generated!"}</p><div className="flex gap-2"><input readOnly value={generatedUrl} className="min-w-0 flex-1 rounded border border-brand-gold/20 bg-white px-3 py-1.5 font-mono text-xs" /><button onClick={handleCopyLink} className="flex shrink-0 items-center gap-1.5 rounded bg-brand-navy px-3 py-1.5 text-xs font-bold text-white"><Copy className="size-3.5" />{copiedLink ? <CheckCircle className="size-3.5 text-brand-gold" /> : "Copy"}</button></div>{qrImage && <div className="flex items-center gap-3 rounded-lg border border-brand-gold/20 bg-white p-3"><img src={qrImage} alt="Scan to verify this financial passport" className="size-24" /><p className="text-xs text-brand-navy/60">{lang === "BM" ? "Imbas kod QR untuk mengesahkan pasport ini." : "Scan this QR code to verify this passport."}</p></div>}</div>}<p className="text-xs text-brand-navy/55">{lang === "BM" ? `Sumber aktif: ${sources.join(", ") || "Tiada rekod"}` : `Active sources: ${sources.join(", ") || "No records"}`}</p></section>
    </div>
  </div>;
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="px-2"><p className="text-[8px] uppercase tracking-wider text-white/60">{label}</p><p className="mt-1 font-mono text-sm font-bold text-brand-gold">{value}</p></div>; }
function ShareOption({ checked, onChange, title, description }: { checked: boolean; onChange: (checked: boolean) => void; title: string; description: string }) { return <label className="flex cursor-pointer items-center gap-3 text-xs text-brand-navy"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-4 rounded border-brand-gold/40 text-brand-gold focus:ring-brand-gold" /><span><span className="block font-bold">{title}</span><span className="text-[10px] text-brand-navy/50">{description}</span></span></label>; }
