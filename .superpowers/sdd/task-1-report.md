# Task 1 Report: Pure schedule helpers + tests

**Status:** DONE  
**Date:** 2026-07-17

## Summary

Implemented pure TypeScript helpers for commitment schedule materialization, month clamping, name sanitization, and image validation. Added unit tests following TDD (RED → GREEN). Updated the evidence upload route to import shared image helpers from `@/lib/images`.

## Files Changed

| Action | File |
|--------|------|
| Modified | `src/lib/commitments.ts` |
| Created | `src/lib/commitments.test.ts` |
| Created | `src/lib/images.ts` |
| Created | `src/lib/images.test.ts` |
| Modified | `app/api/evidence/upload/route.ts` |

## Interfaces Delivered

- **`generateOccurrenceDates(..., { fromDate?, maxOccurrences? })`** — third arg accepts string `fromDate` (backward compatible) or options object; throws `Error('Occurrence materialization limit exceeded')` when cap hit with more dates remaining
- **`clampMonth(month: string): string`** — clamps to `2000-01` … `2100-12`
- **`sanitizeExtractedCommitmentName(name: string): string`** — strips 8+ digit runs, normalizes whitespace, caps at 120 chars
- **`hasValidImageSignature(buffer: Buffer, type: string): boolean`** — validates PNG/JPEG/WEBP magic bytes
- **`assertImageBuffer(buffer: Buffer, mimeType: string, maxBytes: number): void`** — validates size and signature

## TDD Evidence

### Step 1: RED — Failing tests

**Command:**
```bash
npm test -- src/lib/commitments.test.ts src/lib/images.test.ts
```

**Output (exit code 1):**
```
> vitest run src/lib/commitments.test.ts src/lib/images.test.ts

 ❯ src/lib/images.test.ts (0 test)
 ❯ src/lib/commitments.test.ts (5 tests | 5 failed) 8ms
     × throws when materialization would exceed the cap
     × generates from fromDate without rewriting earlier anchors
     × clamps below and above range
     × strips long digit runs
     × does not leave the allowed window when used with clampMonth

 FAIL  src/lib/images.test.ts
Error: Cannot find module './images' imported from .../src/lib/images.test.ts

 FAIL  src/lib/commitments.test.ts > generateOccurrenceDates > throws when materialization would exceed the cap
AssertionError: expected [Function] to throw an error

 FAIL  src/lib/commitments.test.ts > generateOccurrenceDates > generates from fromDate without rewriting earlier anchors
AssertionError: expected undefined to be '2026-03-15'

 FAIL  src/lib/commitments.test.ts > clampMonth > clamps below and above range
TypeError: clampMonth is not a function

 FAIL  src/lib/commitments.test.ts > sanitizeExtractedCommitmentName > strips long digit runs
TypeError: sanitizeExtractedCommitmentName is not a function

 FAIL  src/lib/commitments.test.ts > shiftMonth with clamp > does not leave the allowed window when used with clampMonth
TypeError: clampMonth is not a function

 Test Files  2 failed (2)
      Tests  5 failed (5)
```

**Failure reasons:** Missing `images.ts` module; missing exports `clampMonth`, `sanitizeExtractedCommitmentName`; `generateOccurrenceDates` did not accept options object or throw on cap exceed.

### Step 2: GREEN — Implementation + passing tests

**Command:**
```bash
npm test -- src/lib/commitments.test.ts src/lib/images.test.ts
```

**Output (exit code 0):**
```
> vitest run src/lib/commitments.test.ts src/lib/images.test.ts

 Test Files  2 passed (2)
      Tests  8 passed (8)
   Duration  153ms
```

### Step 3: Full suite verification

**Command:**
```bash
npm test
```

**Output (exit code 0):**
```
> vitest run

 Test Files  5 passed (5)
      Tests  16 passed (16)
   Duration  288ms
```

## Implementation Notes

### `generateOccurrenceDates`

- Replaced simple `fromDate` string param with `string | GenerateOccurrenceOptions` union for backward compatibility
- Loop now runs `index <= maximumOccurrences` and throws at `index === maximumOccurrences` before silently truncating
- Default `maxOccurrences` remains 5_000

### Evidence upload route

- Removed local duplicate `hasValidImageSignature` function
- Imports `hasValidImageSignature` from `@/lib/images`
- Route still performs inline size/MIME checks (unchanged behavior); `assertImageBuffer` is exported for future use

## Self-Review

- [x] TDD followed: tests written first, confirmed RED, then implemented, confirmed GREEN
- [x] Backward compatibility preserved for string `fromDate` third argument
- [x] Hard error on occurrence cap (no silent truncate)
- [x] Month clamp range `2000-01` … `2100-12`
- [x] Image signature validation covers png/jpeg/webp
- [x] No linter errors on touched files
- [x] Full test suite passes (16/16)
- [x] No git commits (no `.git` in workspace)

## Concerns

None.
