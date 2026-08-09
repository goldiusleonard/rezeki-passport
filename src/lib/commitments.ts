import type {
  Commitment,
  CommitmentCategory,
  CommitmentFrequency,
  CommitmentOccurrence,
} from "@/contracts/commitment";

export const MALAYSIA_TIME_ZONE = "Asia/Kuala_Lumpur";

export const commitmentCategoryLabels: Record<CommitmentCategory, string> = {
  housing: "Housing & rent",
  vehicle_transport: "Vehicle & transport",
  loan_financing: "Loan or financing",
  credit_bnpl: "Credit card or BNPL",
  utilities_connectivity: "Utilities & connectivity",
  insurance_takaful: "Insurance or takaful",
  education: "Education or PTPTN",
  family_support: "Family or dependant support",
  business_work: "Business or work costs",
  tax_statutory: "Tax or statutory payment",
  savings_contributions: "Savings or contributions",
  other: "Other",
  instalment: "Instalment",
  rent: "Housing & rent",
  utility: "Utilities & connectivity",
  loan: "Loan or financing",
  insurance: "Insurance or takaful",
};

/** Maps categories retained for legacy record reads to values accepted by the current database constraint. */
export function normaliseCommitmentCategory(category: CommitmentCategory): CommitmentCategory {
  switch (category) {
    case "rent": return "housing";
    case "utility": return "utilities_connectivity";
    case "loan": return "loan_financing";
    case "insurance": return "insurance_takaful";
    case "instalment": return "vehicle_transport";
    default: return category;
  }
}

export const commitmentFrequencyLabels: Record<CommitmentFrequency, string> = {
  none: "One-time",
  weekly: "Weekly",
  fortnightly: "Every two weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

/**
 * Converts a recurring commitment into its monthly equivalent for the
 * affordability profile. The product uses a simple four-week month: weekly
 * amounts are multiplied by four and fortnightly amounts by two. This is not
 * a calendar-average payment schedule.
 */
export function monthlyCommitmentAmount(
  commitment: Pick<Commitment, "amount" | "recurring" | "frequency">,
): number {
  const amount = Number(commitment.amount);
  if (!Number.isFinite(amount) || amount <= 0) return 0;

  switch (normaliseFrequency(commitment)) {
    case "weekly":
      return amount * 4;
    case "fortnightly":
      return amount * 2;
    case "quarterly":
      return amount / 3;
    case "yearly":
      return amount / 12;
    case "monthly":
      return amount;
    case "none":
      return 0;
  }
}

export function monthlyCommitmentTotal(
  commitments: Array<Pick<Commitment, "amount" | "recurring" | "frequency" | "archived_at">>,
): number {
  return commitments
    .filter((commitment) => !commitment.archived_at)
    .reduce((total, commitment) => total + monthlyCommitmentAmount(commitment), 0);
}

function datePartsInMalaysia(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MALAYSIA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return { year: value("year"), month: value("month"), day: value("day") };
}

export function malaysiaDate(date = new Date()): string {
  const parts = datePartsInMalaysia(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function malaysiaMonth(date = new Date()): string {
  return malaysiaDate(date).slice(0, 7);
}

export function monthBounds(month: string): { start: string; endExclusive: string; endInclusive: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthNumber, 1));
  const last = new Date(next.valueOf() - 86_400_000);
  return {
    start: `${month}-01`,
    endExclusive: isoDate(next),
    endInclusive: isoDate(last),
  };
}

export function shiftMonth(month: string, offset: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1)),
  );
}

export function formatDueDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function normaliseFrequency(
  commitment: Pick<Commitment, "recurring" | "frequency">,
): CommitmentFrequency {
  if (!commitment.recurring) return "none";
  return commitment.frequency && commitment.frequency !== "none" ? commitment.frequency : "monthly";
}

function isoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate(),
  ).padStart(2, "0")}`;
}

function parseDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function anchoredMonthDate(anchor: Date, monthOffset: number): Date {
  const rawMonth = anchor.getUTCMonth() + monthOffset;
  const year = anchor.getUTCFullYear() + Math.floor(rawMonth / 12);
  const month = ((rawMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(anchor.getUTCDate(), lastDay)));
}

function occurrenceAt(anchor: Date, frequency: CommitmentFrequency, index: number): Date {
  if (frequency === "weekly" || frequency === "fortnightly") {
    const days = frequency === "weekly" ? 7 : 14;
    return new Date(anchor.valueOf() + index * days * 86_400_000);
  }
  const months = frequency === "monthly" ? index : frequency === "quarterly" ? index * 3 : index * 12;
  return anchoredMonthDate(anchor, months);
}

type GenerateOccurrenceOptions = {
  fromDate?: string;
  maxOccurrences?: number;
};

export function generateOccurrenceDates(
  commitment: Pick<Commitment, "due_date" | "recurring" | "frequency" | "archived_at">,
  throughDate: string,
  fromDateOrOptions: string | GenerateOccurrenceOptions = commitment.due_date,
): string[] {
  const options: GenerateOccurrenceOptions =
    typeof fromDateOrOptions === "string"
      ? { fromDate: fromDateOrOptions }
      : fromDateOrOptions;
  const fromDate = options.fromDate ?? commitment.due_date;
  const maximumOccurrences = options.maxOccurrences ?? 5_000;

  if (throughDate < commitment.due_date) return [];
  const frequency = normaliseFrequency(commitment);
  const anchor = parseDate(commitment.due_date);
  const archivedOn = commitment.archived_at?.slice(0, 10) ?? null;
  const dates: string[] = [];

  for (let index = 0; index <= maximumOccurrences; index += 1) {
    const value = isoDate(frequency === "none" ? anchor : occurrenceAt(anchor, frequency, index));
    if (value > throughDate || (archivedOn && value >= archivedOn)) break;
    if (index === maximumOccurrences) {
      throw new Error("Occurrence materialization limit exceeded");
    }
    if (value >= fromDate) dates.push(value);
    if (frequency === "none") break;
  }

  return dates;
}

export function clampMonth(month: string): string {
  if (month < "2000-01") return "2000-01";
  if (month > "2100-12") return "2100-12";
  return month;
}

export function sanitizeExtractedCommitmentName(name: string): string {
  return name
    .replace(/\d{8,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export function isScheduledOccurrence(
  commitment: Pick<Commitment, "due_date" | "recurring" | "frequency" | "archived_at">,
  dueDate: string,
): boolean {
  return generateOccurrenceDates(commitment, dueDate, dueDate).includes(dueDate);
}

export type OccurrenceStatus = "upcoming" | "paid" | "overdue";

export function occurrenceStatus(
  occurrence: Pick<CommitmentOccurrence, "due_date" | "paid_at">,
  today = malaysiaDate(),
): OccurrenceStatus {
  if (occurrence.paid_at) return "paid";
  return occurrence.due_date < today ? "overdue" : "upcoming";
}
