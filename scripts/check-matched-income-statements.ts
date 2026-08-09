import { readFile } from "node:fs/promises";
import { extractBankStatementIncome } from "@/agents/vision-extraction";

const files = [
  "output/pdf/bank-statement-goldius-leonard-matched-july-2026.pdf",
  "output/pdf/e-wallet-statement-goldius-leonard-matched-july-2026.pdf",
];

async function main() {
  const results = await Promise.all(files.map(async (file) =>
    extractBankStatementIncome(await readFile(file), {
      mimeType: "application/pdf",
      expectedUserName: "Goldius Leonard",
      fetcher: async (input, init) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20_000);
        try {
          const response = await fetch(input, { ...init, signal: controller.signal });
          if (!response.ok) console.error(`Gemini response: ${response.status} ${await response.clone().text()}`);
          return response;
        } finally {
          clearTimeout(timeout);
        }
      },
    }),
  ));

  if (results.some((result) => result.document_verification.status !== "accepted")) {
    throw new Error(`Statement was rejected: ${JSON.stringify(results)}`);
  }
  const total = results.flatMap((result) => result.income_credits).reduce((sum, credit) => sum + credit.amount, 0);
  if (total !== 1250 || results.some((result) => result.period_start !== "2026-07-01" || result.period_end !== "2026-07-31")) {
    throw new Error(`Statements did not match the expected July 2026 total: ${JSON.stringify(results)}`);
  }
  console.log("Matched income statements accepted: RM 1,250.00");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
