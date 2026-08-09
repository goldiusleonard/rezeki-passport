"use client";

import { useMemo, useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import type { MonthlyIncomeStatement } from "@/contracts";
import { formatMoneyMyr, listCompletedMonths } from "@/lib/income-statement";
import { TRANSLATIONS } from "../data";
import type { UserProfile } from "../types";

type Props = {
  user: UserProfile;
  lang: "BM" | "EN";
  onSessionExpired: () => void;
};

function display(value: string | null | undefined): string {
  return value && value.trim() ? value : "—";
}

function formatGeneratedAt(iso: string, lang: "BM" | "EN"): string {
  return new Intl.DateTimeFormat(lang === "BM" ? "ms-MY" : "en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export default function StatementsView({ user, lang, onSessionExpired }: Props) {
  const t = TRANSLATIONS[lang];
  const months = useMemo(() => listCompletedMonths(24), []);
  const [selectedMonth, setSelectedMonth] = useState(months[0] ?? "");
  const [statement, setStatement] = useState<MonthlyIncomeStatement | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadStatement() {
    if (!selectedMonth) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/statements/income?month=${encodeURIComponent(selectedMonth)}&format=json`,
        { credentials: "include", cache: "no-store" },
      );
      if (response.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        setStatement(null);
        setError(typeof data.error === "string" ? data.error : t.statementError);
        return;
      }
      setStatement(data.statement as MonthlyIncomeStatement);
    } catch {
      setStatement(null);
      setError(t.statementError);
    } finally {
      setLoading(false);
    }
  }

  async function downloadPdf() {
    if (!selectedMonth) return;
    setDownloading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/statements/income?month=${encodeURIComponent(selectedMonth)}&format=pdf`,
        { credentials: "include", cache: "no-store" },
      );
      if (response.status === 401) {
        onSessionExpired();
        return;
      }
      if (!response.ok) {
        let message = t.downloadError;
        try {
          const data = await response.json();
          if (typeof data.error === "string") message = data.error;
        } catch {
          /* binary error body */
        }
        setError(message);
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `rezeki-income-statement-${selectedMonth}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(t.downloadError);
    } finally {
      setDownloading(false);
    }
  }

  function printStatement() {
    window.print();
  }

  return (
    <div className="space-y-5">
      <section className="passport-card rounded-xl p-5 sm:p-6 print:hidden">
        <div className="flex items-start gap-3">
          <FileText className="size-6 text-brand-gold shrink-0 mt-0.5" />
          <div>
            <h1 className="font-official text-xl font-bold text-brand-navy">{t.statementsTitle}</h1>
            <p className="mt-1 text-xs leading-5 text-brand-navy/60">{t.statementsSubtitle}</p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
          <label className="grid gap-1.5 text-xs font-semibold text-brand-navy">
            <span>{t.selectMonth}</span>
            <select
              value={selectedMonth}
              onChange={(event) => {
                setSelectedMonth(event.target.value);
                setStatement(null);
                setError(null);
              }}
              className="rounded-lg border border-brand-gold/25 bg-white px-3 py-2 text-sm font-normal"
            >
              {months.map((month) => (
                <option key={month} value={month}>
                  {new Intl.DateTimeFormat(lang === "BM" ? "ms-MY" : "en-MY", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(`${month}-01T00:00:00.000Z`))}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={loadStatement}
            disabled={loading || !selectedMonth}
            className="rounded-lg bg-brand-gold px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-navy disabled:opacity-50"
          >
            {loading ? t.loadingStatement : t.viewStatement}
          </button>

          <button
            type="button"
            onClick={downloadPdf}
            disabled={downloading || !selectedMonth}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-navy/20 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-navy disabled:opacity-50"
          >
            <Download className="size-3.5" />
            {t.downloadPdf}
          </button>

          <button
            type="button"
            onClick={printStatement}
            disabled={!statement}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-navy/20 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-navy disabled:opacity-50"
          >
            <Printer className="size-3.5" />
            {t.printStatement}
          </button>
        </div>

        {error && (
          <p className="mt-3 rounded-lg border border-brand-red/30 bg-brand-red/5 px-3 py-2 text-xs text-brand-red">
            {error}
          </p>
        )}
      </section>

      {!statement && !loading && (
        <section className="passport-card rounded-xl p-8 text-center print:hidden">
          <FileText className="mx-auto size-8 text-brand-gold" />
          <p className="mt-3 text-sm text-brand-navy/70">{t.noStatementYet}</p>
          <p className="mt-1 text-xs text-brand-navy/50">{user.name}</p>
        </section>
      )}

      {statement && (
        <section
          id="statement-print-root"
          className="passport-card rounded-xl p-5 sm:p-8 bg-white print:shadow-none print:border-0"
        >
          <p className="text-[10px] font-mono uppercase tracking-[0.14em] text-brand-gold">
            Rezeki Passport
          </p>
          <h2 className="mt-1 font-official text-2xl font-bold text-brand-navy">
            {statement.title}
          </h2>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand-navy/50">
                {t.holderLabel}
              </p>
              <p className="mt-1 text-sm text-brand-navy">
                {display(statement.identity.name)}
              </p>
              <p className="text-xs font-mono text-brand-navy/60">
                {display(statement.identity.passportNumber)}
              </p>
              <p className="text-xs text-brand-navy/60">{display(statement.identity.email)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand-navy/50">
                {t.periodLabel}
              </p>
              <p className="mt-1 text-sm text-brand-navy">
                {statement.period.startDate} – {statement.period.endDate}
              </p>
              <p className="text-xs text-brand-navy/60">
                {formatGeneratedAt(statement.generatedAt, lang)} (MYT)
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-lg border border-brand-gold/25 bg-brand-paper/60 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy/60">
                {t.grandTotalLabel}
              </p>
              <p className="font-official text-xl font-bold text-brand-navy">
                RM {formatMoneyMyr(statement.grandTotal)}
              </p>
            </div>
            <p className="mt-1 text-xs text-brand-navy/60">
              {t.entriesLabel}: {statement.entryCount}
            </p>
            {statement.sourceTotals.length > 0 && (
              <div className="mt-3 space-y-1 border-t border-brand-gold/20 pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-navy/50">
                  {t.sourceBreakdownLabel}
                </p>
                {statement.sourceTotals.map((source) => (
                  <div
                    key={source.sourceType}
                    className="flex justify-between gap-3 text-xs text-brand-navy"
                  >
                    <span>
                      {source.sourceLabel} ({source.count})
                    </span>
                    <span className="font-mono">RM {formatMoneyMyr(source.total)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-brand-navy/20 text-[10px] uppercase tracking-wider text-brand-navy/50">
                  <th className="py-2 pr-3 font-semibold">{t.colDate}</th>
                  <th className="py-2 pr-3 font-semibold">{t.colSource}</th>
                  <th className="py-2 pr-3 font-semibold">{t.colDescription}</th>
                  <th className="py-2 pr-3 font-semibold">{lang === "BM" ? "Status" : "Status"}</th>
                  <th className="py-2 text-right font-semibold">{t.colAmount}</th>
                </tr>
              </thead>
              <tbody>
                {statement.lineItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-brand-navy/55">
                      {t.emptyMonthHint}
                    </td>
                  </tr>
                ) : (
                  statement.lineItems.map((item, index) => (
                    <tr
                      key={`${item.occurredOn}-${item.sourceType}-${index}`}
                      className="border-b border-brand-navy/10"
                    >
                      <td className="py-2.5 pr-3 font-mono text-xs">{item.occurredOn}</td>
                      <td className="py-2.5 pr-3 text-xs">{item.sourceLabel}</td>
                      <td className="py-2.5 pr-3 text-xs text-brand-navy/75">
                        {display(item.description)}
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <span className={item.isVerified ? "font-semibold text-brand-green" : "text-brand-amber"}>{item.isVerified ? (lang === "BM" ? "✓ Disahkan" : "✓ Verified") : (lang === "BM" ? "○ Belum disahkan" : "○ Unverified")}</span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs">
                        {formatMoneyMyr(item.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-8 border-t border-brand-gold/20 pt-4 text-[11px] leading-5 text-brand-navy/55">
            {statement.disclaimer}
          </p>
        </section>
      )}

      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #statement-print-root,
          #statement-print-root * {
            visibility: visible !important;
          }
          #statement-print-root {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            background: white !important;
          }
        }
      `}</style>
    </div>
  );
}
