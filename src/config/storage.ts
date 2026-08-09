export const storageSettings = {
  bucket: "evidence",
  maxUploadBytes: 10 * 1024 * 1024,
  allowedMimeTypes: [
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/pdf",
  ] as const,
  allowedExtensions: [".png", ".jpg", ".jpeg", ".webp", ".pdf"] as const,
} as const;
