# Task 1: Pure schedule helpers + tests (items 3, 12, 13 helpers)

**Source plan:** `docs/superpowers/plans/2026-07-16-commitments-hardening.md`

## Global Constraints (binding)

- Materialization must **hard-error** past the occurrence cap (no silent truncate at 5000).
- Month navigation clamp: `2000-01` … `2100-12`.
- Storage max upload is `10 * 1024 * 1024` bytes; MIME: png/jpeg/webp.
- Git commits: skip — no `.git` in this workspace.
- After this task: `npm test` for touched tests must pass.

## Files

- Modify: `src/lib/commitments.ts`
- Create: `src/lib/commitments.test.ts`
- Create: `src/lib/images.ts`
- Create: `src/lib/images.test.ts`
- Modify: `app/api/evidence/upload/route.ts` — import from `@/lib/images`, delete local duplicate

## Interfaces to produce

- `generateOccurrenceDates(..., { fromDate?, maxOccurrences? })` throws `Error('Occurrence materialization limit exceeded')` when cap hit with more dates remaining
- Third arg also accepts string `fromDate` for backward compatibility
- `clampMonth(month: string): string`
- `sanitizeExtractedCommitmentName(name: string): string`
- `hasValidImageSignature(buffer: Buffer, type: string): boolean`
- `assertImageBuffer(buffer: Buffer, mimeType: string, maxBytes: number): void`

## Steps (TDD required)

### Step 1: Write failing tests

Create `src/lib/commitments.test.ts`:

```ts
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
```

Create `src/lib/images.test.ts`:

```ts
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
```

### Step 2: Run tests to verify they fail

Run: `npm test -- src/lib/commitments.test.ts src/lib/images.test.ts`  
Expected: FAIL (missing exports / wrong signatures)

### Step 3: Implement helpers

In `src/lib/commitments.ts`, replace `generateOccurrenceDates` signature and body so the third argument is either a string `fromDate` (backward compatible) or an options object:

```ts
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
```

Create `src/lib/images.ts`:

```ts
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
```

Update `app/api/evidence/upload/route.ts` to import `hasValidImageSignature` / `assertImageBuffer` from `@/lib/images` (delete local duplicate).

### Step 4: Run tests to verify they pass

Run: `npm test -- src/lib/commitments.test.ts src/lib/images.test.ts`  
Expected: PASS

Also run full suite once: `npm test`

### Step 5: Commit

**SKIP** — no git in this workspace.

## Report

Write full report to: `/Users/yuxuanchia/Documents/meme/.superpowers/sdd/task-1-report.md`
