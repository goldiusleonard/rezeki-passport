import { renderToBuffer } from "@react-pdf/renderer";
import type { MonthlyIncomeStatement } from "@/contracts";
import { MonthlyIncomeStatementDocument } from "./MonthlyIncomeStatementDocument";

export async function renderMonthlyIncomeStatementPdf(
  statement: MonthlyIncomeStatement,
): Promise<Buffer> {
  // @react-pdf/renderer typings expect DocumentProps; our wrapper Document is valid at runtime.
  return renderToBuffer(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (<MonthlyIncomeStatementDocument statement={statement} />) as any,
  );
}
