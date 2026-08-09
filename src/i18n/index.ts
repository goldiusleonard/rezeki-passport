import { appConfig } from "@/config";

export type Dictionary = {
  continue: string;
  brand: string;
  tagline: string;
  onboardingTitle: string;
  workType: string;
  incomeChannels: string;
  goal: string;
  language: string;
  consent: string;
  visionConsent: string;
  commitmentsTitle: string;
  commitmentsNeedsReview: string;
  uploadTitle: string;
  uploadHint: string;
  reviewTitle: string;
  dashboardTitle: string;
  cashflowTitle: string;
  splitTitle: string;
  shareTitle: string;
  receiverTitle: string;
  missingEvidence: string;
  confirmAll: string;
  generateQr: string;
  revokeLink: string;
};

export const en: Dictionary = {
  continue: "Continue",
  brand: appConfig.app.name,
  tagline: appConfig.app.tagline,
  onboardingTitle: "Get started",
  workType: "What type of work do you do?",
  incomeChannels: "How do you receive income?",
  goal: "What's this for?",
  language: "Language",
  consent:
    "I consent to my evidence being analysed to build my passport.",
  visionConsent:
    "I consent to this proof image being sent to Google Gemini for form-field extraction. This consent applies only to the uploaded image.",
  commitmentsTitle: "Know what your income needs to cover.",
  commitmentsNeedsReview: "Needs careful review",
  uploadTitle: "Upload your income evidence",
  uploadHint: "Bank CSV, payout screenshots, or manual cash entries.",
  reviewTitle: "Review your income records",
  dashboardTitle: "Your Rezeki Passport",
  cashflowTitle: "Cashflow check",
  splitTitle: "Smart Rezeki Split",
  shareTitle: "Share your passport",
  receiverTitle: "Rezeki Passport Summary",
  missingEvidence: "Some months may have incomplete evidence.",
  confirmAll: "Confirm all",
  generateQr: "Generate QR",
  revokeLink: "Revoke link",
};

export const bm: Dictionary = {
  continue: "Teruskan",
  brand: appConfig.app.name,
  tagline: appConfig.app.tagline,
  onboardingTitle: "Mula di sini",
  workType: "Apakah jenis kerja anda?",
  incomeChannels: "Bagaimana anda menerima pendapatan?",
  goal: "Untuk apakah ini?",
  language: "Bahasa",
  consent:
    "Saya bersetuju bukti saya dianalisis untuk membina pasport saya.",
  visionConsent:
    "Saya bersetuju imej bukti ini dihantar ke Google Gemini untuk pengekstrakan medan borang. Persetujuan ini terikat kepada imej yang dimuat naik.",
  commitmentsTitle: "Ketahui apa yang pendapatan anda perlu tanggung.",
  commitmentsNeedsReview: "Perlu semakan teliti",
  uploadTitle: "Muat naik bukti pendapatan",
  uploadHint: "CSV bank, tangkapan skrin payout, atau rekod tunai.",
  reviewTitle: "Semak rekod pendapatan anda",
  dashboardTitle: "Pasport Rezeki anda",
  cashflowTitle: "Semakan aliran tunai",
  splitTitle: "Pecahan Rezeki Pintar",
  shareTitle: "Kongsi pasport anda",
  receiverTitle: "Ringkasan Pasport Rezeki",
  missingEvidence: "Sesetengah bulan mungkin mempunyai bukti tidak lengkap.",
  confirmAll: "Sahkan semua",
  generateQr: "Jana QR",
  revokeLink: "Batalkan pautan",
};

export function getDict(lang: "BM" | "EN"): Dictionary {
  return lang === "BM" ? bm : en;
}
