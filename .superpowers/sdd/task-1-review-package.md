=== FILES CHANGED (Task 1) ===
-rw-r--r--  1 yuxuanchia  staff  3380 Jul 17 00:04 app/api/evidence/upload/route.ts
-rw-r--r--  1 yuxuanchia  staff  1677 Jul 17 00:04 src/lib/commitments.test.ts
-rw-r--r--  1 yuxuanchia  staff  6708 Jul 17 00:04 src/lib/commitments.ts
-rw-r--r--  1 yuxuanchia  staff   771 Jul 17 00:04 src/lib/images.test.ts
-rw-r--r--  1 yuxuanchia  staff   932 Jul 17 00:04 src/lib/images.ts

=== src/lib/commitments.ts ===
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

export const commitmentFrequencyLabels: Record<CommitmentFrequency, string> = {
  none: "One-time",
  weekly: "Weekly",
  fortnightly: "Every two weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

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

=== src/lib/commitments.test.ts ===
import { describe, expect, it } from "vitest";
import {
  clampMonth,
  generateOccurrenceDates,
  sanitizeExtractedCommitmentName,
  shiftMonth,
} from "./commitments";

describe("generateOccurrenceDates", () => {
  it("throws when materialization would exceed the cap", () => {
    expect(() =>
      generateOccurrenceDates(
        {
          due_date: "2020-01-01",
          recurring: true,
          frequency: "weekly",
          archived_at: null,
        },
        "2100-12-31",
        { maxOccurrences: 10 },
      ),
    ).toThrow(/materialization limit/i);
  });

  it("generates from fromDate without rewriting earlier anchors", () => {
    const dates = generateOccurrenceDates(
      {
        due_date: "2026-01-15",
        recurring: true,
        frequency: "monthly",
        archived_at: null,
      },
      "2026-04-30",
      { fromDate: "2026-03-01" },
    );
    expect(dates[0]).toBe("2026-03-15");
    expect(dates).not.toContain("2026-01-15");
  });
});

describe("clampMonth", () => {
  it("clamps below and above range", () => {
    expect(clampMonth("1999-12")).toBe("2000-01");
    expect(clampMonth("2101-01")).toBe("2100-12");
    expect(clampMonth("2026-07")).toBe("2026-07");
  });
});

describe("sanitizeExtractedCommitmentName", () => {
  it("strips long digit runs", () => {
    expect(sanitizeExtractedCommitmentName("Maybank 123456789012")).toBe("Maybank");
  });
});

describe("shiftMonth with clamp", () => {
  it("does not leave the allowed window when used with clampMonth", () => {
    expect(clampMonth(shiftMonth("2000-01", -1))).toBe("2000-01");
    expect(clampMonth(shiftMonth("2100-12", 1))).toBe("2100-12");
  });
});

=== src/lib/images.ts ===
export function hasValidImageSignature(buffer: Buffer, type: string): boolean {
  if (type === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (type === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (type === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }
  return false;
}

export function assertImageBuffer(buffer: Buffer, mimeType: string, maxBytes: number): void {
  if (buffer.length === 0) throw new Error("The selected image is empty");
  if (buffer.length > maxBytes) throw new Error("Image must be 10 MB or smaller");
  if (!hasValidImageSignature(buffer, mimeType)) {
    throw new Error("The selected file is not a valid image");
  }
}

=== src/lib/images.test.ts ===
import { describe, expect, it } from "vitest";
import { assertImageBuffer, hasValidImageSignature } from "./images";

describe("hasValidImageSignature", () => {
  it("accepts PNG magic bytes", () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
    expect(hasValidImageSignature(png, "image/png")).toBe(true);
  });

  it("rejects non-images", () => {
    expect(hasValidImageSignature(Buffer.from("hello"), "image/png")).toBe(false);
  });
});

describe("assertImageBuffer", () => {
  it("rejects oversized buffers", () => {
    const png = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.alloc(100),
    ]);
    expect(() => assertImageBuffer(png, "image/png", 50)).toThrow(/10 MB|smaller|size/i);
  });
});

=== app/api/evidence/upload/route.ts ===
import { randomUUID } from "crypto";
import { z } from "zod";
import { appConfig } from "@/config";
import { jsonError, jsonOk, parseJson } from "@/lib/http";
import { hasValidImageSignature } from "@/lib/images";
import { removeEvidenceIfUnreferenced } from "@/lib/supabase/commitments";
import { requireUser } from "@/lib/supabase/server";

const deleteEvidenceSchema = z.object({ evidence_path: z.string().min(1).max(500) });

export async function POST(req: Request) {
  try {
    const { supabase, user } = await requireUser();
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("Choose an image to upload", 400);
    if (file.size === 0) return jsonError("The selected image is empty", 400);
    if (file.size > appConfig.storage.maxUploadBytes) return jsonError("Image must be 10 MB or smaller", 413);
    if (!appConfig.storage.allowedMimeTypes.includes(file.type as never)) {
      return jsonError("Only PNG, JPEG, and WEBP images are accepted", 415);
    }

    const extension = file.name.toLowerCase().match(/\.(png|jpe?g|webp)$/)?.[1];
    if (!extension) return jsonError("Use a PNG, JPG, JPEG, or WEBP file", 415);
    const expectedMime = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
    if (file.type !== expectedMime) return jsonError("The image type does not match its file extension", 415);

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidImageSignature(buffer, file.type)) return jsonError("The selected file is not a valid image", 415);

    const evidencePath = `${user.id}/${randomUUID()}.${extension === "jpeg" ? "jpg" : extension}`;
    const { error } = await supabase.storage
      .from(appConfig.storage.bucket)
      .upload(evidencePath, buffer, { contentType: file.type, upsert: false });
    if (error) return jsonError("Unable to store the proof image", 400);

    const { data: signed, error: signedError } = await supabase.storage
      .from(appConfig.storage.bucket)
      .createSignedUrl(evidencePath, 60 * 10);
    if (signedError) {
      await supabase.storage.from(appConfig.storage.bucket).remove([evidencePath]);
      return jsonError("Unable to prepare the proof image", 400);
    }

    return jsonOk({ evidence_path: evidencePath, signed_url: signed.signedUrl }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";
    return jsonError(message === "Unauthenticated" ? message : "Unable to upload image", message === "Unauthenticated" ? 401 : 400);
  }
}

export async function DELETE(req: Request) {
  try {
    const { supabase, user } = await requireUser();
    const { evidence_path: evidencePath } = deleteEvidenceSchema.parse(await parseJson(req));
    if (!evidencePath.startsWith(`${user.id}/`)) return jsonError("Proof image does not belong to the current user", 403);

    const removed = await removeEvidenceIfUnreferenced(supabase, user.id, evidencePath);
    if (!removed) return jsonError("Proof image is in use or could not be removed", 409);
    return jsonOk({ removed: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed";
    return jsonError(message === "Unauthenticated" ? message : "Unable to remove image", message === "Unauthenticated" ? 401 : 400);
  }
}
