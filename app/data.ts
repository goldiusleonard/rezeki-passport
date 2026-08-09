"use client";

import { CommitmentRecord, IncomeRecord, MonthSummary, MonthlySummaryResponse, SourceType, TotalsSummary, UserProfile } from "./types";

const STORAGE_KEY_USER_ID = "rezeki_active_user_id";
const STORAGE_KEY_USERS = "rezeki_users_list";
const STORAGE_KEY_INCOME = "rezeki_income_records";
const STORAGE_KEY_COMMITMENTS = "rezeki_commitments";
const STORAGE_VERSION_KEY = "rezeki_data_version";
const STORAGE_VERSION = "2";

// Kept only for compatibility with legacy upload UI; no placeholder images are shown.
export const MOCK_RECEIPT_GP_1 = null;
export const MOCK_RECEIPT_GP_2 = null;
export const MOCK_RECEIPT_QR = null;

function readStored<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const value = localStorage.getItem(key);
  if (!value) {
    localStorage.setItem(key, JSON.stringify(fallback));
    return fallback;
  }
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function setStored<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function initializeStorage() {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(STORAGE_VERSION_KEY) !== STORAGE_VERSION) {
    localStorage.removeItem(STORAGE_KEY_USER_ID);
    localStorage.removeItem(STORAGE_KEY_USERS);
    localStorage.removeItem(STORAGE_KEY_INCOME);
    localStorage.removeItem(STORAGE_KEY_COMMITMENTS);
    localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
  }
  readStored<UserProfile[]>(STORAGE_KEY_USERS, []);
  readStored<IncomeRecord[]>(STORAGE_KEY_INCOME, []);
  readStored<CommitmentRecord[]>(STORAGE_KEY_COMMITMENTS, []);
}

function users() { initializeStorage(); return readStored<UserProfile[]>(STORAGE_KEY_USERS, []); }
function incomes() { initializeStorage(); return readStored<IncomeRecord[]>(STORAGE_KEY_INCOME, []); }
function commitments() { initializeStorage(); return readStored<CommitmentRecord[]>(STORAGE_KEY_COMMITMENTS, []); }

export async function getActiveUserId(): Promise<string> {
  initializeStorage();
  return localStorage.getItem(STORAGE_KEY_USER_ID) || "";
}

export async function getActiveUser(): Promise<UserProfile | null> {
  const userId = await getActiveUserId();
  const user = users().find((item) => item.user_id === userId);
  if (!user && userId) localStorage.removeItem(STORAGE_KEY_USER_ID);
  return user ?? null;
}

export async function updateActiveUserProfile(profile: Partial<UserProfile>): Promise<UserProfile> {
  const userId = await getActiveUserId();
  const list = users();
  const index = list.findIndex((user) => user.user_id === userId);
  if (index === -1) throw new Error("User not found");
  list[index] = { ...list[index], ...profile };
  setStored(STORAGE_KEY_USERS, list);
  return list[index];
}

export async function registerUser(user: Omit<UserProfile, "user_id">, userId = `user_${crypto.randomUUID()}`): Promise<UserProfile> {
  const profile = { ...user, user_id: userId };
  const list = users();
  const index = list.findIndex(
    (item) => item.user_id === userId || item.email.toLowerCase() === user.email.toLowerCase(),
  );
  if (index === -1) list.push(profile);
  else list[index] = profile;
  setStored(STORAGE_KEY_USERS, list);
  localStorage.setItem(STORAGE_KEY_USER_ID, profile.user_id);
  return profile;
}

/** Keeps the legacy shell's display profile aligned with a successful server-side login. */
export async function syncAuthenticatedUser(profile: UserProfile): Promise<UserProfile> {
  const list = users();
  const index = list.findIndex((user) => user.user_id === profile.user_id);

  if (index === -1) list.push(profile);
  else list[index] = { ...list[index], ...profile };

  setStored(STORAGE_KEY_USERS, list);
  localStorage.setItem(STORAGE_KEY_USER_ID, profile.user_id);
  return index === -1 ? profile : list[index];
}

export async function loginUser(email: string): Promise<UserProfile> {
  const list = users();
  const profile = list.find((user) => user.email.toLowerCase() === email.toLowerCase());
  if (!profile) throw new Error("No account found. Please sign up first.");
  localStorage.setItem(STORAGE_KEY_USER_ID, profile.user_id);
  return profile;
}

export async function switchUserAccount(userId: string): Promise<UserProfile> {
  const profile = users().find((user) => user.user_id === userId);
  if (!profile) throw new Error("User not found");
  localStorage.setItem(STORAGE_KEY_USER_ID, profile.user_id);
  return profile;
}

export async function getIncomeRecords(userId: string) { return incomes().filter((item) => item.user_id === userId); }

export async function addIncomeRecord(userId: string, record: Omit<IncomeRecord, "income_id" | "user_id" | "created_at">): Promise<IncomeRecord> {
  const item: IncomeRecord = { ...record, income_id: `inc_${crypto.randomUUID()}`, user_id: userId, created_at: new Date().toISOString() };
  const list = incomes(); list.push(item); setStored(STORAGE_KEY_INCOME, list); return item;
}

export async function deleteIncomeRecord(userId: string, incomeId: string) {
  setStored(STORAGE_KEY_INCOME, incomes().filter((item) => !(item.user_id === userId && item.income_id === incomeId)));
}

export async function getCommitments(userId: string) { return commitments().filter((item) => item.user_id === userId); }

export async function addCommitment(userId: string, commitment: Omit<CommitmentRecord, "commitment_id" | "user_id" | "created_at" | "status">): Promise<CommitmentRecord> {
  const item: CommitmentRecord = { ...commitment, commitment_id: `com_${crypto.randomUUID()}`, user_id: userId, status: "upcoming", created_at: new Date().toISOString() };
  const list = commitments(); list.push(item); setStored(STORAGE_KEY_COMMITMENTS, list); return item;
}

export async function markCommitmentPaid(userId: string, commitmentId: string, proofImage: string | null = null) {
  const list = commitments();
  const item = list.find((commitment) => commitment.user_id === userId && commitment.commitment_id === commitmentId);
  if (item) { item.status = "paid"; item.proof_image_path = proofImage; setStored(STORAGE_KEY_COMMITMENTS, list); }
}

export async function resetAllUserData(userId: string) {
  setStored(STORAGE_KEY_INCOME, incomes().filter((item) => item.user_id !== userId));
  setStored(STORAGE_KEY_COMMITMENTS, commitments().filter((item) => item.user_id !== userId));
}

export async function getMonthlySummary(
  userId: string,
  loadedIncomeRecords?: IncomeRecord[],
  loadedCommitmentRecords?: CommitmentRecord[],
): Promise<MonthlySummaryResponse> {
  const [incomeRecords, commitmentRecords] = loadedIncomeRecords && loadedCommitmentRecords
    ? [loadedIncomeRecords, loadedCommitmentRecords]
    : await Promise.all([getIncomeRecords(userId), getCommitments(userId)]);
  const monthSet = new Set([...incomeRecords.map((item) => item.occurred_on.slice(0, 7)), ...commitmentRecords.map((item) => item.due_date.slice(0, 7))]);
  if (monthSet.size === 0) monthSet.add(new Date().toISOString().slice(0, 7));
  const months = [...monthSet].sort().map((month): MonthSummary => {
    const monthIncome = incomeRecords.filter((item) => item.occurred_on.startsWith(month));
    const monthCommitments = commitmentRecords.filter((item) => item.due_date.startsWith(month));
    const income_total = monthIncome.reduce((sum, item) => sum + item.amount, 0);
    const commitment_total = monthCommitments.reduce((sum, item) => sum + item.amount, 0);
    const income_by_source: Record<SourceType, number> = { gig_platform: 0, duitnow_qr_sale: 0, bank_transfer: 0, e_wallet: 0, cash: 0 };
    monthIncome.forEach((item) => { income_by_source[item.source_type] += item.amount; });
    const coverage_ratio = commitment_total ? income_total / commitment_total : income_total ? 5 : 0;
    const coverage_level = income_total || commitment_total ? coverage_ratio >= 1.2 ? "green" : coverage_ratio >= 1 ? "yellow" : "red" : "none";
    const paid_commitment_count = monthCommitments.filter((item) => item.status === "paid").length;
    const scheduled_commitment_count = monthCommitments.length;
    return { month, income_total, income_count: monthIncome.length, verified_income_total: 0, verified_income_count: 0, unverified_income_total: income_total, unverified_income_count: monthIncome.length, income_by_source, commitment_total, commitment_count: monthCommitments.length, net: income_total - commitment_total, coverage_ratio, coverage_level, scheduled_commitment_count, paid_commitment_count, commitment_paid_rate: scheduled_commitment_count ? paid_commitment_count / scheduled_commitment_count : null };
  });
  const incomeMonths = months.filter((month) => month.income_total > 0);
  const totals: TotalsSummary = {
    avg_monthly_income: incomeMonths.length ? Math.round(incomeMonths.reduce((sum, month) => sum + month.income_total, 0) / incomeMonths.length) : 0,
    best_month: incomeMonths.reduce((best, month) => !best || month.income_total > best.income_total ? month : best, incomeMonths[0])?.month || "",
    worst_month: incomeMonths.reduce((worst, month) => !worst || month.income_total < worst.income_total ? month : worst, incomeMonths[0])?.month || "",
    months_with_records: incomeMonths.length,
    proof_coverage: incomeRecords.length ? Math.round(incomeRecords.filter((item) => item.proof_image_path).length / incomeRecords.length * 100) : 0,
  };
  return { months, totals, has_income_records: incomeRecords.length > 0 };
}

export const TRANSLATIONS = {
  BM: { dashboard: "Papan Pemuka", income: "Pendapatan", commitments: "Komitmen", passport: "Pasport Kewangan", logout: "Log Keluar", changeLanguage: "Tukar Bahasa", currentMonth: "Bulan Semasa", netIncome: "Pendapatan Bersih", upcomingCommitments: "Komitmen Akan Datang", sourceBreakdown: "Pecahan Sumber", noIncomeYet: "Tiada pendapatan direkodkan bulan ini â€” ambil gambar resit pertama anda untuk mulakan pasport anda.", passportStrength: "Kekuatan Pasport", building: "Sedang Dibina", addRecord: "Tambah Rekod", proofCoverage: "Liputan Bukti Rasmi", proofStrong: "Bukti Kukuh", needsCheck: "Perlu Semakan", gigPlatform: "Platform Gig", qrSales: "Jualan QR DuitNow", bankTransfer: "Pindahan Bank", eWallet: "E-Dompet", cashSales: "Tunai", manualEntry: "Rekod Manual", saveIncome: "Simpan Pendapatan", saveCommitment: "Simpan Komitmen", duplicateAlert: "Rekod ini kelihatan serupa dengan kemasukan RM{amount} dari 2 hari lepas â€” simpan juga?", saveAnyway: "Simpan Juga", cancel: "Batal", uploadProof: "Muat Naik Bukti", takePhoto: "Ambil Gambar Resit / Penyata", readingProof: "Membaca bukti anda...", paid: "Telah Dibayar", overdue: "Tunggakan", upcoming: "Akan Datang", markAsPaid: "Tandakan Telah Dibayar", officialRecord: "REKOD RASMI", disclaimer: "PENAFIAN: Dokumen ini dijana berdasarkan bukti pendapatan kendiri yang dilaporkan oleh pengguna bersama dokumen sokongan. Ia bukan penilaian kredit bank rasmi.", covered: "Anda Dilindungi Bulan Ini", tight: "Aliran Tunai Ketat", atRisk: "Beresiko Tinggi", averageIncome: "Purata Pendapatan", monthLabel: "Bulan", statements: "Penyata", statementsTitle: "Penyata Pendapatan Bulanan", statementsSubtitle: "Eksport penyata jelas untuk mana-mana bulan penuh yang telah tamat.", selectMonth: "Bulan penyata", viewStatement: "Lihat penyata", downloadPdf: "Muat turun PDF", printStatement: "Cetak", noStatementYet: "Pilih bulan yang telah tamat dan lihat penyata anda.", emptyMonthHint: "Tiada pendapatan direkodkan untuk bulan ini.", loadingStatement: "Memuatkan penyata…", statementError: "Tidak dapat memuatkan penyata.", downloadError: "Tidak dapat memuat turun PDF.", holderLabel: "Pemegang", periodLabel: "Tempoh", grandTotalLabel: "Jumlah keseluruhan", entriesLabel: "Rekod", sourceBreakdownLabel: "Mengikut sumber", colDate: "Tarikh", colSource: "Sumber", colDescription: "Keterangan", colAmount: "Jumlah (RM)" },
  EN: { dashboard: "Dashboard", income: "Income History", commitments: "Commitments", passport: "Financial Passport", logout: "Log Out", changeLanguage: "Change Language", currentMonth: "Current Month", netIncome: "Net Income", upcomingCommitments: "Upcoming Commitments", sourceBreakdown: "Source Breakdown", noIncomeYet: "No income recorded yet this month â€” snap your first receipt to start your passport.", passportStrength: "Passport Strength", building: "Building", addRecord: "Add Record", proofCoverage: "Official Proof Coverage", proofStrong: "Strong proof", needsCheck: "Needs check", gigPlatform: "Gig Platform", qrSales: "DuitNow QR Sales", bankTransfer: "Bank Transfer", eWallet: "E-Wallet", cashSales: "Cash", manualEntry: "Manual Entry", saveIncome: "Save this income", saveCommitment: "Save this commitment", duplicateAlert: "This looks similar to your RM{amount} entry from 2 days ago â€” save anyway?", saveAnyway: "Save anyway", cancel: "Cancel", uploadProof: "Upload Proof", takePhoto: "Take Receipt / Statement Photo", readingProof: "Reading your proof...", paid: "Paid", overdue: "Overdue", upcoming: "Upcoming", markAsPaid: "Mark as Paid", officialRecord: "OFFICIAL RECORD", disclaimer: "DISCLAIMER: This document is generated based on self-reported income evidence and supporting documents. It is not an official bank credit assessment.", covered: "You're covered this month", tight: "Tight cash flow", atRisk: "High risk", averageIncome: "Average Income", monthLabel: "Month", statements: "Statements", statementsTitle: "Monthly Income Statement", statementsSubtitle: "Export a clear statement for any completed month.", selectMonth: "Statement month", viewStatement: "View statement", downloadPdf: "Download PDF", printStatement: "Print", noStatementYet: "Choose a completed month and view your statement.", emptyMonthHint: "No income recorded for this month.", loadingStatement: "Loading statement…", statementError: "Unable to load statement.", downloadError: "Unable to download PDF.", holderLabel: "Holder", periodLabel: "Period", grandTotalLabel: "Grand total", entriesLabel: "Entries", sourceBreakdownLabel: "By source", colDate: "Date", colSource: "Source", colDescription: "Description", colAmount: "Amount (RM)" },
};
