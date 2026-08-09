import PDFDocument from "pdfkit";

export type PayslipIncomeRecord = {
  occurred_on: string;
  amount: number | string;
  source_type: string;
  description?: string | null;
};

type PersonalIncomeSummaryInput = {
  holderName: string;
  month: string;
  income: PayslipIncomeRecord[];
  generatedAt?: Date;
};

const navy = "#102A4C";
const gold = "#C99224";
const green = "#248D56";
const line = "#E8DFC9";
const muted = "#68758A";

function money(value: number) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    minimumFractionDigits: 2,
  }).format(value);
}

function sourceLabel(source: string) {
  return source.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function periodLabel(month: string) {
  return new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T00:00:00Z`));
}

function receiptLabel(record: PayslipIncomeRecord) {
  return record.description?.trim() || sourceLabel(record.source_type);
}

/** Generates a user-owned income summary. It deliberately contains no employer or payroll claims. */
export async function createPersonalIncomeSummaryPdf(input: PersonalIncomeSummaryInput): Promise<Buffer> {
  const document = new PDFDocument({ size: "A4", margin: 52, info: { Title: "Personal Income Summary" } });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const completed = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });

  const total = input.income.reduce((sum, record) => sum + Number(record.amount), 0);
  const generatedAt = input.generatedAt ?? new Date();
  const width = document.page.width;

  document.rect(0, 0, width, 100).fill(navy);
  document.fillColor(gold).font("Helvetica-Bold").fontSize(9).text("REZEKI PASSPORT", 52, 28);
  document.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(22).text("Personal Income Summary", 52, 50);
  document.fillColor("#D9E2EF").font("Helvetica-Bold").fontSize(8).text("USER-GENERATED RECORD", 405, 58, { width: 138, align: "right" });

  document.fillColor("#FFF4DA").roundedRect(52, 122, 491, 30, 6).fill();
  document.fillColor("#815A12").font("Helvetica-Bold").fontSize(8)
    .text("NOT AN EMPLOYER-ISSUED PAYSLIP - GENERATED FROM RECORDED INCOME", 65, 133, { width: 465, align: "center" });

  document.fillColor(muted).font("Helvetica-Bold").fontSize(9).text("ACCOUNT HOLDER", 52, 181);
  document.fillColor(navy).font("Helvetica-Bold").fontSize(16).text(input.holderName, 52, 198);
  document.fillColor(muted).font("Helvetica-Bold").fontSize(9).text("REPORTING PERIOD", 345, 181);
  document.fillColor(navy).font("Helvetica-Bold").fontSize(12).text(periodLabel(input.month), 345, 199, { width: 198, align: "right" });

  document.fillColor("#EDF7F0").roundedRect(52, 240, 491, 84, 10).fill();
  document.fillColor(green).font("Helvetica-Bold").fontSize(9).text("TOTAL RECORDED INCOME", 76, 260);
  document.fillColor(green).font("Helvetica-Bold").fontSize(25).text(money(total), 76, 280);
  document.fillColor(navy).font("Helvetica-Bold").fontSize(10).text(`${input.income.length} income record${input.income.length === 1 ? "" : "s"}`, 392, 286, { width: 124, align: "right" });

  let y = 363;
  document.fillColor(navy).font("Helvetica-Bold").fontSize(11).text("Recorded income", 52, y);
  y += 26;
  document.fillColor(line).rect(52, y, 491, 22).fill();
  document.fillColor(muted).font("Helvetica-Bold").fontSize(8);
  document.text("DATE", 62, y + 7);
  document.text("DESCRIPTION", 150, y + 7);
  document.text("SOURCE", 365, y + 7);
  document.text("AMOUNT", 472, y + 7, { width: 60, align: "right" });
  y += 30;

  const rows = input.income.slice(0, 12);
  for (const record of rows) {
    if (y > 700) {
      document.addPage();
      y = 60;
    }
    document.fillColor("#F6F3EC").rect(52, y - 4, 491, 25).fill();
    document.fillColor(navy).font("Helvetica").fontSize(8.5);
    document.text(record.occurred_on, 62, y + 4, { width: 78 });
    document.text(receiptLabel(record), 150, y + 4, { width: 204, ellipsis: true });
    document.text(sourceLabel(record.source_type), 365, y + 4, { width: 98, ellipsis: true });
    document.font("Helvetica-Bold").text(money(Number(record.amount)), 472, y + 4, { width: 60, align: "right" });
    y += 31;
  }

  if (input.income.length > rows.length) {
    document.fillColor(muted).font("Helvetica-Oblique").fontSize(8)
      .text(`${input.income.length - rows.length} additional record(s) are not shown in this summary.`, 52, y + 5);
  }

  const footerY = Math.max(y + 35, 730);
  document.strokeColor(line).lineWidth(0.8).moveTo(52, footerY).lineTo(543, footerY).stroke();
  document.fillColor(muted).font("Helvetica").fontSize(7.5)
    .text("This personal income summary is based on records submitted by the account holder. It is not a payslip, proof of employment, tax document, or credit decision.", 52, footerY + 12, { width: 380 });
  document.text(`Generated ${generatedAt.toISOString().slice(0, 10)}`, 430, footerY + 12, { width: 113, align: "right" });

  document.end();
  return completed;
}
