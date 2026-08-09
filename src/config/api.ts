import { env } from "./env";

export const apiSettings = {
  baseUrl: env.NEXT_PUBLIC_APP_URL,
  routes: {
    users: "/api/users",
    consent: "/api/consent",
    evidenceUpload: "/api/evidence/upload",
    evidenceExtract: "/api/evidence/extract",
    transactions: "/api/transactions",
    analysisIncome: "/api/analysis/income",
    analysisCashflow: "/api/analysis/cashflow",
    rezekiSplit: "/api/rezeki-split",
    passportGenerate: "/api/passport/generate",
    passportShareLink: "/api/passport/share-link",
    shareLinks: "/api/share-links",
    commitments: "/api/commitments",
    userData: (id: string) => `/api/users/${id}/data`,
    sharePage: (token: string) => `/share/${token}`,
    shareApi: (token: string) => `/api/share/${token}`,
  },
} as const;
