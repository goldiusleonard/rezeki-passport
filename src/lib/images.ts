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

export function hasValidPdfSignature(buffer: Buffer): boolean {
  return buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-";
}

export function assertProofBuffer(buffer: Buffer, mimeType: string, maxBytes: number): void {
  if (mimeType === "application/pdf") {
    if (buffer.length === 0) throw new Error("The selected PDF is empty");
    if (buffer.length > maxBytes) throw new Error("PDF must be 10 MB or smaller");
    if (!hasValidPdfSignature(buffer)) throw new Error("The selected file is not a valid PDF");
    return;
  }
  assertImageBuffer(buffer, mimeType, maxBytes);
}
