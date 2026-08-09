import { describe, expect, it } from "vitest";
import { assertImageBuffer, assertProofBuffer, hasValidImageSignature } from "./images";

describe("hasValidImageSignature", () => {
  it("accepts PNG magic bytes", () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
    expect(hasValidImageSignature(png, "image/png")).toBe(true);
  });

  it("rejects non-images", () => {
    expect(hasValidImageSignature(Buffer.from("hello"), "image/png")).toBe(false);
  });
});

describe("assertProofBuffer", () => {
  it("accepts a PDF signature and rejects a disguised PDF", () => {
    expect(() => assertProofBuffer(Buffer.from("%PDF-1.7"), "application/pdf", 50)).not.toThrow();
    expect(() => assertProofBuffer(Buffer.from("not a PDF"), "application/pdf", 50)).toThrow(/valid PDF/i);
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
