import { appConfig } from "@/config";

export function formatMoney(amount: number, currency = appConfig.app.currency): string {
  return new Intl.NumberFormat(appConfig.app.locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatMyrAmount(amount: number): string {
  return new Intl.NumberFormat("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function incomeRangeLabel(amount: number): string {
  const low = Math.floor(amount / 500) * 500;
  const high = low + 500;
  return `RM${low.toLocaleString()}–RM${high.toLocaleString()}`;
}
