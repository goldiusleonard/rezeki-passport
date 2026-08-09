import { describe, expect, it } from "vitest";
import {
  findPossibleIncomeDuplicate,
  incomeDuplicateDateRange,
} from "./duplicate-detection";

describe("income duplicate detector", () => {
  it("uses an inclusive +/- one-day UTC date range", () => {
    expect(incomeDuplicateDateRange("2026-07-16")).toEqual({
      from: "2026-07-15",
      to: "2026-07-17",
    });
  });

  it("flags only the same amount within the duplicate window", () => {
    const candidates = [
      { income_id: "same-day", amount: 86.4, occurred_on: "2026-07-16" },
      { income_id: "one-day-away", amount: 86.4, occurred_on: "2026-07-17" },
      { income_id: "too-old", amount: 86.4, occurred_on: "2026-07-18" },
      { income_id: "different-amount", amount: 86.5, occurred_on: "2026-07-16" },
    ];

    expect(findPossibleIncomeDuplicate({ amount: 86.4, occurred_on: "2026-07-16" }, candidates)).toBe("same-day");
    expect(findPossibleIncomeDuplicate({ amount: 100, occurred_on: "2026-07-16" }, candidates)).toBeNull();
  });

  it("rejects impossible calendar dates instead of silently normalising them", () => {
    expect(() => incomeDuplicateDateRange("2026-02-30")).toThrow("valid YYYY-MM-DD");
  });
});
