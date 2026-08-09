export const complianceSettings = {
  bannedPhrases: [
    "credit score",
    "loan approval",
    "approved for loan",
    "guaranteed loan",
    "official income certificate",
    "credit rating",
    "skor kredit",
    "kelulusan pinjaman",
  ],
  rewriteMap: {
    "credit score": "income evidence summary",
    "loan approval": "discussion support material",
    "approved for loan": "suitable for discussion with the receiving party",
    "guaranteed loan": "income summary for consideration",
    "official income certificate": "user-provided income evidence summary",
    "credit rating": "income consistency indicator",
    "skor kredit": "ringkasan bukti pendapatan",
    "kelulusan pinjaman": "bahan sokongan perbincangan",
  } as Record<string, string>,
} as const;
