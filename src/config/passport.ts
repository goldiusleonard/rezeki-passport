export const passportSettings = {
  defaultDisclaimer:
    "This is an income evidence summary, not a credit score or loan approval.",
  receiverDisclaimer:
    "This is not a credit score, loan approval, or official income certificate. It is an income evidence summary based on user-provided records. Final decision belongs to the receiving party.",
  shareModes: ["basic", "rental", "cooperative", "custom"] as const,
  defaultShareMode: "rental" as const,
  defaultFieldsShared: [
    "average_monthly_income",
    "income_consistency",
    "proof_confidence",
  ] as const,
  expiryOptionsDays: [7, 14, 30] as const,
  defaultExpiryDays: 14,
} as const;
