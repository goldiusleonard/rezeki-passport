/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

"use client";

import { useState, useEffect } from "react";
import { UserProfile, MonthSummary, MonthlySummaryResponse } from "../types";
import { TRANSLATIONS } from "../data";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from "recharts";
import {
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Shield,
  CircleDot,
  PlusCircle,
  Sparkles
} from "lucide-react";

interface DashboardViewProps {
  user: UserProfile;
  lang: "BM" | "EN";
  onTabChange: (tab: string) => void;
  onUnauthorized?: () => void;
  // Trigger active income upload flow directly from dashboard
  onTriggerIncomeUpload?: () => void;
}

export default function DashboardView({
  user,
  lang,
  onTabChange,
  onUnauthorized,
  onTriggerIncomeUpload
}: DashboardViewProps) {
  const [summary, setSummary] = useState<MonthlySummaryResponse | null>(null);
  const [kycVerified, setKycVerified] = useState(false);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setLoadError(null);
      try {
        const [summaryResponse, kycResponse] = await Promise.all([
          fetch("/api/summary/monthly?months=6", { cache: "no-store" }),
          fetch("/api/kyc", { cache: "no-store" }),
        ]);
        if (!summaryResponse.ok || !kycResponse.ok) {
          const failed = !summaryResponse.ok ? summaryResponse : kycResponse;
          const payload = await failed.json().catch(() => null) as { error?: string } | null;
          throw new Error(payload?.error ?? "Unable to load dashboard");
        }
        const sumData = await summaryResponse.json() as MonthlySummaryResponse;
        const kycData = await kycResponse.json() as { verification?: { status?: string } | null };
        setSummary(sumData);
        setKycVerified(kycData.verification?.status === "verified");
        
        setSelectedMonthIndex(Math.max(sumData.months.length - 1, 0));
      } catch (err) {
        console.error("Dashboard failed to load", err);
        const message = err instanceof Error ? err.message : "Unable to load dashboard";
        if (message === "Unauthenticated") {
          onUnauthorized?.();
          return;
        }
        setLoadError(message);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [onUnauthorized, user]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <span className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-brand-gold border-t-transparent"></span>
        <span className="text-xs font-semibold text-brand-navy/60 font-mono">
          {lang === "BM" ? "Menghubungkan Pasport..." : "Syncing Passport..."}
        </span>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="rounded-xl border border-brand-red/30 bg-brand-red/10 p-5 text-sm text-brand-red" role="alert">
        {lang === "BM"
          ? `Papan pemuka tidak dapat dimuatkan${loadError ? `: ${loadError}` : "."}`
          : `The dashboard could not be loaded${loadError ? `: ${loadError}` : "."}`}
      </div>
    );
  }

  const activeMonthSummary: MonthSummary | undefined = summary.months[selectedMonthIndex];
  
  // Format Month Title
  const getMonthName = (monthStr: string) => {
    const [year, month] = monthStr.split("-");
    const monthsBM = ["Januari", "Februari", "Mac", "April", "Mei", "Jun", "Julai", "Ogos", "September", "Oktober", "November", "Disember"];
    const monthsEN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const index = parseInt(month, 10) - 1;
    return lang === "BM" ? `${monthsBM[index]} ${year}` : `${monthsEN[index]} ${year}`;
  };

  // Switch Month Handler
  const handlePrevMonth = () => {
    if (selectedMonthIndex > 0) {
      setSelectedMonthIndex(selectedMonthIndex - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonthIndex < summary.months.length - 1) {
      setSelectedMonthIndex(selectedMonthIndex + 1);
    }
  };

  // Coverage feeling messages
  const getCoverageBadge = (ratio: number, level: string) => {
    if (ratio === 0 && level === "none") {
      return {
        text: lang === "BM" ? "Tiada rekod data" : "No records recorded",
        color: "bg-brand-navy/10 text-brand-navy/70 border-brand-navy/20",
        feeling: lang === "BM" ? "Pasport kosong" : "Empty passport profile",
        icon: AlertCircle
      };
    }
    if (level === "green") {
      return {
        text: lang === "BM" ? "Aliran Selamat" : "Fully Covered",
        color: "bg-brand-green/10 text-brand-green border-brand-green/30",
        feeling: lang === "BM" ? "Komitmen Anda Dilindungi! 🎉" : "All commitments fully covered! 🎉",
        icon: CheckCircle2
      };
    }
    if (level === "yellow") {
      return {
        text: lang === "BM" ? "Aliran Sederhana" : "Just Covered",
        color: "bg-brand-amber/10 text-brand-amber border-brand-amber/30",
        feeling: lang === "BM" ? "Kedudukan kewangan terkawal." : "Cash flow is covered, stay alert.",
        icon: HelpCircle
      };
    }
    return {
      text: lang === "BM" ? "Perlu Rekod" : "At Risk",
      color: "bg-brand-red/10 text-brand-red border-brand-red/30",
      feeling: lang === "BM" ? "Komitmen melebihi bukti pendapatan." : "Evidence of income is less than commitments.",
      icon: AlertCircle
    };
  };

  const coverageDetails = activeMonthSummary
    ? getCoverageBadge(activeMonthSummary.coverage_ratio, activeMonthSummary.coverage_level)
    : { text: "", color: "", feeling: "", icon: AlertCircle };

  const CoverageIcon = coverageDetails.icon;

  const commitmentPaidRate = activeMonthSummary?.commitment_paid_rate ?? null;

  // Recharts Chart Data formatting
  const chartData = summary.months.map(m => ({
    name: getMonthName(m.month).split(" ")[0], // May, June, July
    [lang === "BM" ? "Pendapatan" : "Income"]: m.income_total,
    [lang === "BM" ? "Komitmen" : "Commitments"]: m.commitment_total
  }));

  // Source Type translate label
  const getSourceLabel = (src: string) => {
    switch (src) {
      case "gig_platform": return t.gigPlatform;
      case "duitnow_qr_sale": return t.qrSales;
      case "bank_transfer": return t.bankTransfer;
      case "e_wallet": return t.eWallet;
      case "cash": return t.cashSales;
      default: return src;
    }
  };

  // The first-income prompt should only appear until the user has recorded an income.
  const isColdStart = !summary.has_income_records;

  return (
    <div className="space-y-6">

      {!kycVerified && (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-brand-amber/35 bg-brand-amber/10 p-4 shadow-sm sm:flex-row sm:items-center">
          <div className="flex gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-full border border-brand-amber/40 bg-white text-brand-amber">
              <Shield className="size-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-brand-navy">{lang === "BM" ? "Lengkapkan pengesahan identiti" : "Complete identity verification"}</h2>
              <p className="mt-1 text-xs leading-5 text-brand-navy/70">{lang === "BM" ? "Muat naik dokumen ID dan swafoto untuk mengesahkan profil Pasport Kewangan anda." : "Upload an ID document and selfie to verify your Financial Passport profile."}</p>
            </div>
          </div>
          <button onClick={() => onTabChange("profile")} className="shrink-0 rounded-lg border border-brand-gold/40 bg-brand-navy px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-gold shadow transition hover:bg-brand-navy/95">
            {lang === "BM" ? "Sahkan identiti" : "Verify identity"}
          </button>
        </div>
      )}

      {/* Cold-Start State Banner */}
      {isColdStart && (
        <div className="p-4 rounded-xl border border-brand-gold/40 bg-brand-navy text-[#EFEAE0] relative overflow-hidden shadow-lg animate-fade-in flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="absolute right-0 bottom-0 opacity-10 pointer-events-none transform translate-y-4 translate-x-4">
            <Shield className="w-48 h-48 text-brand-gold" />
          </div>
          <div className="flex gap-3">
            <div className="w-10 h-10 rounded-full bg-brand-gold/10 border border-brand-gold flex items-center justify-center text-brand-gold flex-shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight text-white uppercase font-official">
                {lang === "BM" ? "KEKUATAN PASPORT: SEDANG DIBINA" : "PASSPORT STRENGTH: BUILDING"}
              </h2>
              <p className="text-xs text-[#EFEAE0]/80 mt-1 max-w-lg">
                {lang === "BM"
                  ? "Daftar slip tunai, resit, atau QR DuitNow hari ini untuk mengukuhkan reputasi rasmi kewangan anda bagi tujuan pinjaman atau sewa rumah."
                  : "Record your cash receipts, pay slips, or DuitNow QR sales today to build a trusted proof of income for rental agreements or loans."}
              </p>
            </div>
          </div>
          <button
            onClick={onTriggerIncomeUpload || (() => onTabChange("income"))}
            className="px-4 py-2 bg-brand-gold hover:bg-brand-gold/95 text-brand-navy rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all w-full sm:w-auto justify-center shadow"
            id="cold-start-action-btn"
          >
            <PlusCircle className="w-4 h-4" />
            {lang === "BM" ? "REKOD PENDAPATAN PERTAMA" : "RECORD FIRST INCOME"}
          </button>
        </div>
      )}

      {/* Month Selector Strip */}
      <div className="flex items-center justify-between bg-white/70 p-3 rounded-xl border border-brand-gold/20 shadow-sm">
        <button
          onClick={handlePrevMonth}
          disabled={selectedMonthIndex === 0}
          className={`p-1.5 rounded-lg border border-brand-gold/25 text-brand-navy transition-all ${
            selectedMonthIndex === 0 ? "opacity-30 cursor-not-allowed" : "hover:bg-brand-paper"
          }`}
          id="prev-month-btn"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-brand-gold" />
          <span className="text-sm font-bold uppercase tracking-wider font-mono">
            {activeMonthSummary ? getMonthName(activeMonthSummary.month) : ""}
          </span>
        </div>

        <button
          onClick={handleNextMonth}
          disabled={selectedMonthIndex === summary.months.length - 1}
          className={`p-1.5 rounded-lg border border-brand-gold/25 text-brand-navy transition-all ${
            selectedMonthIndex === summary.months.length - 1 ? "opacity-30 cursor-not-allowed" : "hover:bg-brand-paper"
          }`}
          id="next-month-btn"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {activeMonthSummary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Main This-Month Ledger Card */}
          <div className="md:col-span-2 passport-card rounded-xl p-6 flex flex-col justify-between relative overflow-hidden">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-navy/60 font-mono">
                    {lang === "BM" ? "Lapor Kewangan Bulan Ini" : "This Month's Summary"}
                  </h3>
                  <p className="text-xl font-official font-bold text-brand-navy mt-1">
                    {getMonthName(activeMonthSummary.month)}
                  </p>
                </div>
                {/* Coverage Pill badge */}
                <div className={`relative z-10 px-2.5 py-1 rounded-full border text-xs font-bold flex items-center gap-1.5 ${coverageDetails.color}`}>
                  <CoverageIcon className="w-3.5 h-3.5" />
                  <span>{coverageDetails.text}</span>
                </div>
              </div>

              {/* Grid amounts */}
              <div className="grid grid-cols-3 gap-4 border-t border-b border-brand-gold/15 py-4 my-4">
                <div className="text-left">
                  <p className="text-[10px] uppercase font-bold text-brand-navy/60 tracking-wider">
                    {lang === "BM" ? "Jumlah Pendapatan" : "Total Income"}
                  </p>
                  <p className="text-lg sm:text-xl font-bold font-mono text-brand-navy mt-1">
                    RM {activeMonthSummary.income_total.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-brand-navy/50 font-sans mt-0.5">
                    {activeMonthSummary.income_count} {lang === "BM" ? "rekod bukti" : "proof records"}
                  </p>
                </div>

                <div className="text-left">
                  <p className="text-[10px] uppercase font-bold text-brand-navy/60 tracking-wider">
                    {lang === "BM" ? "Jumlah Komitmen" : "Total Commitments"}
                  </p>
                  <p className="text-lg sm:text-xl font-bold font-mono text-brand-navy mt-1 text-brand-navy/80">
                    RM {activeMonthSummary.commitment_total.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-brand-navy/50 font-sans mt-0.5">
                    {activeMonthSummary.commitment_count} {lang === "BM" ? "komitmen aktif" : "active commitments"}
                  </p>
                </div>

                <div className="text-left border-l border-brand-gold/10 pl-4">
                  <p className="text-[10px] uppercase font-bold text-brand-navy/60 tracking-wider">
                    {t.netIncome}
                  </p>
                  <p className={`text-lg sm:text-xl font-bold font-mono mt-1 ${
                    activeMonthSummary.net >= 0 ? "text-brand-green" : "text-brand-red"
                  }`}>
                    RM {activeMonthSummary.net.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-brand-navy/50 font-sans mt-0.5">
                    {lang === "BM" ? "Baki lebihan tunai" : "Net disposable cash"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 mt-2">
                <div className="w-1.5 h-1.5 rounded-full bg-brand-gold animate-ping"></div>
                <p className="text-xs font-semibold italic text-brand-navy/80">
                  {coverageDetails.feeling}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-brand-green/25 bg-brand-green/5 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-brand-green">{lang === "BM" ? "Pendapatan disahkan" : "Verified income"}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-brand-navy">RM {activeMonthSummary.verified_income_total.toLocaleString()}</p>
                  <p className="mt-0.5 text-[10px] text-brand-navy/55">{activeMonthSummary.verified_income_count} {lang === "BM" ? "rekod penyata sepadan" : "statement-matched records"}</p>
                </div>
                <div className="rounded-lg border border-brand-amber/25 bg-brand-amber/5 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-brand-amber">{lang === "BM" ? "Pendapatan belum disahkan" : "Unverified income"}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-brand-navy">RM {activeMonthSummary.unverified_income_total.toLocaleString()}</p>
                  <p className="mt-0.5 text-[10px] text-brand-navy/55">{activeMonthSummary.unverified_income_count} {lang === "BM" ? "rekod belum dipadankan" : "records not yet matched"}</p>
                </div>
              </div>
            </div>

            {/* Passport Cover Accent Rule */}
            <div className="mt-6 pt-4 border-t border-brand-gold/10 flex justify-between items-center text-[10px] text-brand-navy/50 font-mono">
              <span>REZ-ID: {user.user_id.toUpperCase()}</span>
              <span>VERIFIED EVIDENCE SOURCE</span>
            </div>
          </div>

          {/* Source Breakdown Panel */}
          <div className="bg-white/90 p-6 rounded-xl border border-brand-gold/25 shadow-sm flex flex-col justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy/60 mb-4 font-mono flex items-center gap-1.5">
                <CircleDot className="w-3.5 h-3.5 text-brand-gold" />
                {t.sourceBreakdown}
              </h3>
              
              {activeMonthSummary.income_total === 0 ? (
                <div className="py-10 text-center text-xs text-brand-navy/50 italic">
                  {lang === "BM" ? "Tiada pecahan pendapatan." : "No income records for breakdown."}
                </div>
              ) : (
                <div className="space-y-4">
                  {Object.entries(activeMonthSummary.income_by_source).map(([source, amt]) => {
                    const percentage = activeMonthSummary.income_total > 0 
                      ? Math.round((amt / activeMonthSummary.income_total) * 100)
                      : 0;
                    
                    if (amt === 0) return null;

                    return (
                      <div key={source} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span>{getSourceLabel(source)}</span>
                          <span className="font-mono">RM {amt.toLocaleString()} ({percentage}%)</span>
                        </div>
                        <div className="h-1.5 w-full bg-brand-navy/5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-brand-gold transition-all duration-500"
                            style={{ width: `${percentage}%` }}
                          ></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Micro details of platform representation */}
            <div className="mt-6 pt-4 border-t border-brand-gold/10 text-[10px] text-brand-navy/50">
              {lang === "BM" 
                ? "* Bukti platform gig dibina dari tangkapan skrin aplikasi rasmi rider."
                : "* Gig platform proof built from validated rider application screens."}
            </div>
          </div>

        </div>
      )}

      {/* Grid containing Chart and Upcoming Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Six Month Bar Chart */}
        <div className="md:col-span-2 bg-white/95 p-6 rounded-xl border border-brand-gold/20 shadow-sm">
          <div className="flex items-center mb-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy/60 font-mono flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-brand-gold" />
              {lang === "BM" ? "Analisis Aliran Kewangan (6 Bulan)" : "Cash Flow Trend (Last 6 Months)"}
            </h3>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 10, left: -20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#16233f0a" />
                <XAxis dataKey="name" stroke="#16233f99" style={{ fontSize: 11, fontFamily: "monospace" }} />
                <YAxis stroke="#16233f99" style={{ fontSize: 11, fontFamily: "monospace" }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#16233F",
                    border: "1px solid #B98B34",
                    borderRadius: "8px",
                    color: "#EFEAE0",
                    fontSize: 12,
                    fontFamily: "Inter, sans-serif"
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
                <Bar
                  dataKey={lang === "BM" ? "Pendapatan" : "Income"}
                  fill="#B98B34"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey={lang === "BM" ? "Komitmen" : "Commitments"}
                  fill="#16233F"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Scheduled payment completion */}
        <div className="bg-white/90 p-6 rounded-xl border border-brand-gold/25 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy/60 mb-4 font-mono flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-brand-gold" />
              {lang === "BM" ? "Kadar Bayaran Komitmen" : "Commitment Payment Rate"}
            </h3>
            <div className="py-8 text-center">
              <p className={`font-mono text-5xl font-bold ${commitmentPaidRate === null ? "text-brand-navy/40" : commitmentPaidRate >= 1 ? "text-brand-green" : "text-brand-amber"}`}>{commitmentPaidRate === null ? "—" : `${Math.round(commitmentPaidRate * 100)}%`}</p>
              <p className="mt-3 text-xs text-brand-navy/60">{activeMonthSummary.scheduled_commitment_count === 0 ? (lang === "BM" ? "Tiada bayaran berjadual bulan ini." : "No payments scheduled this month.") : (lang === "BM" ? `${activeMonthSummary.paid_commitment_count} daripada ${activeMonthSummary.scheduled_commitment_count} bayaran disahkan.` : `${activeMonthSummary.paid_commitment_count} of ${activeMonthSummary.scheduled_commitment_count} payments verified.`)}</p>
            </div>
          </div>

          <button
            onClick={() => onTabChange("commitments")}
            className="w-full mt-4 py-2 border border-brand-gold/30 hover:border-brand-gold bg-brand-navy text-brand-gold font-bold uppercase tracking-wider text-[10px] rounded-lg transition-all"
            id="view-commitments-dashboard-btn"
          >
            {lang === "BM" ? "URUS KOMITMEN" : "MANAGE COMMITMENTS"}
          </button>
        </div>

      </div>

    </div>
  );
}
