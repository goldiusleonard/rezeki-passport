export const VISION_CONSENT_POLICY_VERSION = "vision-extract-v1" as const;

export function visionConsentText(lang: "BM" | "EN"): string {
  if (lang === "BM") {
    return "Saya bersetuju imej bukti atau PDF ini dihantar ke Google Gemini untuk pengekstrakan medan borang. Persetujuan ini terikat kepada fail yang dimuat naik.";
  }
  return "I consent to this proof image or PDF being sent to Google Gemini for form-field extraction. This consent applies only to the uploaded file.";
}
