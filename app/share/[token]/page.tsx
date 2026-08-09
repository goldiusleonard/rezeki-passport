"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { formatMyrAmount } from "@/lib/format";

type MonthlyCommitment = {
  month: string;
  total: number;
  commitmentCount?: number;
  // Retained so shares created before the profile migration still render.
  paidCount?: number;
};

type Passport = {
  holder: { name: string; passportNumber?: string; workTypes: string[]; kycStatus?: "verified" | "not_verified" };
  period: { from: string; to: string };
  metrics: {
    averageMonthlyIncome?: number;
    monthsWithRecords?: number;
    sources?: string[];
    proofCoverage?: number;
    monthlyCommitments?: MonthlyCommitment[];
  };
  disclaimer: string;
  issuedAt: string;
};

function commitmentCountLabel(commitment: MonthlyCommitment) {
  if (commitment.commitmentCount !== undefined) {
    return `${commitment.commitmentCount} commitment${commitment.commitmentCount === 1 ? "" : "s"}`;
  }

  const paidCount = commitment.paidCount ?? 0;
  return `${paidCount} payment${paidCount === 1 ? "" : "s"}`;
}

export default function SharedPassport({ params }: { params: Promise<{ token: string }> }) {
  const [passport, setPassport] = useState<Passport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void params.then(async ({ token }) => {
      const response = await fetch(`/api/public/passport/${token}`, { cache: "no-store" });
      const data = await response.json() as Passport & { error?: string };
      if (!response.ok) setError(data.error ?? "Unable to verify this passport.");
      else setPassport(data);
    });
  }, [params]);

  if (error) {
    return <main className="min-h-screen grid place-items-center bg-brand-paper p-6"><div className="max-w-md rounded-xl border border-brand-red/30 bg-white p-8 text-center text-brand-navy"><ShieldAlert className="mx-auto size-10 text-brand-red" /><h1 className="mt-4 font-official text-xl font-bold">Passport unavailable</h1><p className="mt-2 text-sm text-brand-navy/60">{error}</p></div></main>;
  }
  if (!passport) {
    return <main className="min-h-screen grid place-items-center bg-brand-paper text-sm text-brand-navy/60">Verifying financial passport…</main>;
  }

  const metrics = passport.metrics;
  return (
    <main className="min-h-screen bg-brand-paper p-5 text-brand-navy">
      <article className="mx-auto max-w-xl rounded-2xl border-2 border-brand-gold bg-white p-6 shadow-lg">
        <div className="flex items-start justify-between border-b border-brand-gold/20 pb-5">
          <div><p className="font-mono text-[10px] tracking-[0.2em] text-brand-gold">REZEKI PASSPORT</p><h1 className="mt-1 font-official text-2xl font-bold">Financial Passport</h1></div>
          <CheckCircle2 className="size-8 text-brand-gold" />
        </div>
        <section className="mt-5"><p className="text-xs text-brand-navy/50">Passport holder</p><h2 className="font-official text-xl font-bold">{passport.holder.name}</h2><p className="mt-1 font-mono text-xs text-brand-navy/60">{passport.holder.passportNumber}</p></section>
        <p className={`mt-4 rounded-lg border px-3 py-2 text-center text-xs font-semibold ${passport.holder.kycStatus === "verified" ? "border-brand-green/30 bg-brand-green/10 text-brand-green" : "border-brand-navy/15 bg-brand-paper text-brand-navy/65"}`}>KYC status: {passport.holder.kycStatus === "verified" ? "Verified" : "Not verified"}</p>
        <p className="mt-5 text-xs text-brand-navy/60">Evidence period: {passport.period.from} to {passport.period.to}</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {metrics.averageMonthlyIncome !== undefined && <Metric label="Average monthly income" value={`RM ${formatMyrAmount(metrics.averageMonthlyIncome)}`} />}
          {metrics.monthsWithRecords !== undefined && <Metric label="Months with records" value={String(metrics.monthsWithRecords)} />}
          {metrics.proofCoverage !== undefined && <Metric label="Proof coverage" value={`${Math.round(metrics.proofCoverage * 100)}%`} />}
        </div>
        {metrics.sources && <p className="mt-5 text-sm"><span className="text-brand-navy/50">Income sources: </span>{metrics.sources.join(", ") || "No records"}</p>}
        {metrics.monthlyCommitments && (
          <section className="mt-5">
            <h2 className="text-sm font-semibold">Commitment summary</h2>
            <div className="mt-2 space-y-2">
              {metrics.monthlyCommitments.map((commitment) => (
                <div key={commitment.month} className="flex justify-between rounded-lg bg-brand-paper px-3 py-2 text-xs">
                  <span>{commitment.month}</span>
                  <span>{commitmentCountLabel(commitment)} · RM {formatMyrAmount(commitment.total)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        <p className="mt-6 border-t border-brand-gold/15 pt-4 text-xs leading-5 text-brand-navy/55">{passport.disclaimer}</p>
      </article>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-brand-navy p-3 text-white"><p className="text-[10px] uppercase tracking-wider text-white/55">{label}</p><p className="mt-1 font-mono font-bold text-brand-gold">{value}</p></div>;
}
