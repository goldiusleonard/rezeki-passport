"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileCheck2,
  LoaderCircle,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Trash2,
  WalletCards,
} from "lucide-react";
import {
  commitmentsResponseSchema,
  type Commitment,
  type CommitmentOccurrence,
  type CommitmentsResponse,
} from "@/contracts";
import {
  clampMonth,
  commitmentCategoryLabels,
  commitmentFrequencyLabels,
  formatDueDate,
  formatMonth,
  malaysiaMonth,
  normaliseFrequency,
  occurrenceStatus,
  shiftMonth,
  type OccurrenceStatus,
} from "@/lib/commitments";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CommitmentForm } from "./CommitmentForm";
import styles from "./commitments.module.css";

type View = "payments" | "schedules";
type StatusFilter = "all" | "remaining" | "paid" | "overdue";
type CommitmentsClientProps = {
  onUnauthenticated?: () => void;
};

const money = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

async function errorMessage(response: Response, fallback: string) {
  try {
    const body = await response.json() as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

function statusLabel(status: OccurrenceStatus) {
  return status === "paid" ? "Paid" : status === "overdue" ? "Overdue" : "Upcoming";
}

export function CommitmentsClient({ onUnauthenticated }: CommitmentsClientProps) {
  const [month, setMonth] = useState(() => malaysiaMonth());
  const [view, setView] = useState<View>("payments");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [data, setData] = useState<CommitmentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingAction, setPendingAction] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Commitment | null>(null);

  const endUnauthenticatedSession = useCallback(() => {
    if (onUnauthenticated) {
      void onUnauthenticated();
    } else {
      window.location.assign("/");
    }
  }, [onUnauthenticated]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        setLoading(true);
        setPageError("");
      }
    });

    fetch(`/api/commitments?month=${encodeURIComponent(month)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.status === 401) {
          endUnauthenticatedSession();
          return null;
        }
        if (!response.ok) throw new Error(await errorMessage(response, "Unable to load commitments"));
        return commitmentsResponseSchema.parse(await response.json());
      })
      .then((result) => {
        if (result) setData(result);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPageError(error instanceof Error ? error.message : "Unable to load commitments");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [endUnauthenticatedSession, month, refreshKey]);

  const commitmentsById = useMemo(
    () => new Map(data?.commitments.map((commitment) => [commitment.commitment_id, commitment]) ?? []),
    [data],
  );

  const monthOccurrences = data?.occurrences ?? [];
  const overdueOccurrences = data?.overdue_occurrences ?? [];
  const dueTotal = monthOccurrences.reduce((sum, occurrence) => sum + Number(occurrence.amount), 0);
  const remainingOccurrences = monthOccurrences.filter((occurrence) => !occurrence.paid_at);
  const remainingTotal = remainingOccurrences.reduce((sum, occurrence) => sum + Number(occurrence.amount), 0);
  const overdueTotal = overdueOccurrences.reduce((sum, occurrence) => sum + Number(occurrence.amount), 0);
  const paidCount = monthOccurrences.filter((occurrence) => occurrence.paid_at).length;

  const visibleOccurrences = monthOccurrences.filter((occurrence) => {
    const status = occurrenceStatus(occurrence);
    if (filter === "remaining") return status !== "paid";
    if (filter === "paid") return status === "paid";
    if (filter === "overdue") return status === "overdue";
    return true;
  });

  const activeCommitments = (data?.commitments ?? []).filter((commitment) => !commitment.archived_at);

  function refresh() {
    setRefreshKey((current) => current + 1);
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(commitment: Commitment) {
    setEditing(commitment);
    setFormOpen(true);
  }

  async function changePayment(occurrence: CommitmentOccurrence, paid: boolean) {
    const key = `${occurrence.commitment_id}:${occurrence.due_date}`;
    setPendingAction(key);
    setActionError("");
    try {
      let actualAmount: number | undefined;
      if (paid && occurrence.amount_is_estimate) {
        const scheduled = Number(occurrence.scheduled_amount ?? occurrence.amount);
        const entered = window.prompt("Enter the actual amount paid (RM)", String(scheduled));
        if (entered === null) return;
        const parsed = Number(entered);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new Error("Enter a valid actual amount greater than RM 0");
        }
        actualAmount = parsed;
      }

      const response = await fetch(`/api/commitments/${occurrence.commitment_id}/payments`, {
        method: paid ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          due_date: occurrence.due_date,
          ...(actualAmount !== undefined ? { actual_amount: actualAmount } : {}),
        }),
      });
      if (response.status === 401) {
        endUnauthenticatedSession();
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response, "Unable to update payment"));
      refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to update payment");
    } finally {
      setPendingAction("");
    }
  }

  async function archiveCommitment(commitment: Commitment) {
    const confirmed = window.confirm(
      `Archive “${commitment.name}”? Future unpaid payments will be removed, while past payment history stays available.`,
    );
    if (!confirmed) return;

    setPendingAction(`archive:${commitment.commitment_id}`);
    setActionError("");
    try {
      const response = await fetch(`/api/commitments/${commitment.commitment_id}`, { method: "DELETE" });
      if (response.status === 401) {
        endUnauthenticatedSession();
        return;
      }
      if (!response.ok) throw new Error(await errorMessage(response, "Unable to archive commitment"));
      refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to archive commitment");
    } finally {
      setPendingAction("");
    }
  }

  function reviewOverdue() {
    const oldest = overdueOccurrences[0];
    if (!oldest) return;
    setMonth(oldest.due_date.slice(0, 7));
    setView("payments");
    setFilter("overdue");
  }

  return (
    <div className={styles.page}>
      <section className={styles.intro}>
        <div>
          <h1><ReceiptText aria-hidden="true" /> Commitments</h1>
          <p className={styles.eyebrow}>Payment planning record</p>
        </div>
        {formOpen ? (
          <button className={styles.backButton} type="button" onClick={() => setFormOpen(false)}>
            <ChevronLeft aria-hidden="true" /> Back
          </button>
        ) : (
          <button className={styles.addButton} type="button" onClick={openCreate}>
            <Plus aria-hidden="true" /> Add commitment
          </button>
        )}
      </section>

      {formOpen && (
        <CommitmentForm
          key={editing?.commitment_id ?? "new"}
          commitment={editing}
          onCancel={() => setFormOpen(false)}
          onSaved={refresh}
          onUnauthenticated={endUnauthenticatedSession}
        />
      )}

      {!formOpen && <section className={styles.summaryGrid} aria-label={`Commitment summary for ${formatMonth(month)}`}>
        <article className={styles.summaryCard}>
          <div className={styles.cardIcon}><CalendarDays aria-hidden="true" /></div>
          <span>Scheduled in {formatMonth(month)}</span>
          <strong>{money.format(dueTotal)}</strong>
          <small>{monthOccurrences.length} payment{monthOccurrences.length === 1 ? "" : "s"}</small>
        </article>
        <article className={styles.summaryCard}>
          <div className={styles.cardIcon}><WalletCards aria-hidden="true" /></div>
          <span>Remaining to pay</span>
          <strong>{money.format(remainingTotal)}</strong>
          <small>{paidCount} of {monthOccurrences.length} marked paid</small>
        </article>
        <article className={`${styles.summaryCard} ${overdueOccurrences.length ? styles.overdueCard : styles.clearCard}`}>
          <div className={styles.cardIcon}>{overdueOccurrences.length ? <CircleAlert aria-hidden="true" /> : <Check aria-hidden="true" />}</div>
          <span>Overdue across all months</span>
          <strong>{money.format(overdueTotal)}</strong>
          <small>{overdueOccurrences.length ? `${overdueOccurrences.length} payment${overdueOccurrences.length === 1 ? "" : "s"} need attention` : "No overdue payments"}</small>
          {overdueOccurrences.length > 0 && (
            <button type="button" className={styles.cardLink} onClick={reviewOverdue}>Review overdue</button>
          )}
        </article>
      </section>}

      {!formOpen && actionError && <div className={styles.actionError} role="alert">{actionError}</div>}

      {!formOpen && <section className={styles.workspace}>
        <Tabs value={view} onValueChange={(value) => setView(value as View)} className={styles.workspaceTabs}>
        <header className={styles.workspaceHeader}>
          <TabsList className={styles.viewTabs} aria-label="Commitment views">
            <TabsTrigger value="payments" className={view === "payments" ? styles.activeTab : undefined}>
              Payments
            </TabsTrigger>
            <TabsTrigger value="schedules" className={view === "schedules" ? styles.activeTab : undefined}>
              Schedules
            </TabsTrigger>
          </TabsList>

          {view === "payments" && (
            <div className={styles.monthPicker}>
              <button
                type="button"
                onClick={() => setMonth((current) => clampMonth(shiftMonth(current, -1)))}
                aria-label="Previous month"
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <strong>{formatMonth(month)}</strong>
              <button
                type="button"
                onClick={() => setMonth((current) => clampMonth(shiftMonth(current, 1)))}
                aria-label="Next month"
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        {loading ? (
          <div className={styles.loadingState} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" /> Loading commitments…</div>
        ) : pageError ? (
          <div className={styles.errorState} role="alert">
            <CircleAlert aria-hidden="true" />
            <div><strong>We couldn’t load your commitments.</strong><p>{pageError}</p></div>
            <button type="button" onClick={refresh}>Try again</button>
          </div>
        ) : (
          <>
            <TabsContent value="payments" className={styles.tabPanel}>
              <div className={styles.filterBar} aria-label="Filter payments">
                {(["all", "remaining", "paid", "overdue"] as StatusFilter[]).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={filter === value}
                    className={filter === value ? styles.activeFilter : undefined}
                    onClick={() => setFilter(value)}
                  >
                    {value === "all" ? "All" : value === "remaining" ? "Remaining" : value === "paid" ? "Paid" : "Overdue"}
                  </button>
                ))}
              </div>
              <PaymentList
                occurrences={visibleOccurrences}
                commitmentsById={commitmentsById}
                pendingAction={pendingAction}
                onPaidChange={changePayment}
                onEdit={openEdit}
                onAdd={openCreate}
                filter={filter}
                month={month}
              />
            </TabsContent>
            <TabsContent value="schedules" className={styles.tabPanel}>
              <ScheduleList
                commitments={activeCommitments}
                pendingAction={pendingAction}
                onEdit={openEdit}
                onArchive={archiveCommitment}
                onAdd={openCreate}
              />
            </TabsContent>
          </>
        )}
        </Tabs>
      </section>}

      {!formOpen && <aside className={styles.guidance}>
        <ReceiptText aria-hidden="true" />
        <div>
          <strong>What belongs here?</strong>
          <p>Regular or scheduled payments such as rent, vehicle financing, PTPTN, takaful, utilities, family support, or fixed work costs. Daily food and fuel usually do not need to be added.</p>
        </div>
      </aside>}
    </div>
  );
}

type PaymentListProps = {
  occurrences: CommitmentOccurrence[];
  commitmentsById: Map<string, Commitment>;
  pendingAction: string;
  onPaidChange: (occurrence: CommitmentOccurrence, paid: boolean) => Promise<void>;
  onEdit: (commitment: Commitment) => void;
  onAdd: () => void;
  filter: StatusFilter;
  month: string;
};

function PaymentList({
  occurrences,
  commitmentsById,
  pendingAction,
  onPaidChange,
  onEdit,
  onAdd,
  filter,
  month,
}: PaymentListProps) {
  if (!occurrences.length) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}><CalendarDays aria-hidden="true" /></div>
        <h2>{filter === "all" ? `No payments in ${formatMonth(month)}` : `No ${filter} payments in ${formatMonth(month)}`}</h2>
        <p>Add rent, instalments, bills, or other scheduled payments to understand what your income needs to cover.</p>
        <button type="button" className={styles.secondaryButton} onClick={onAdd}><Plus aria-hidden="true" /> Add commitment</button>
      </div>
    );
  }

  return (
    <div className={styles.paymentList}>
      {occurrences.map((occurrence) => {
        const commitment = commitmentsById.get(occurrence.commitment_id);
        if (!commitment) return null;
        const status = occurrenceStatus(occurrence);
        const key = `${occurrence.commitment_id}:${occurrence.due_date}`;
        const pending = pendingAction === key;
        return (
          <article className={styles.paymentRow} key={occurrence.occurrence_id}>
            <div className={styles.paymentDate}>
              <span>{new Date(`${occurrence.due_date}T00:00:00Z`).toLocaleDateString("en-MY", { month: "short", timeZone: "UTC" })}</span>
              <strong>{occurrence.due_date.slice(8)}</strong>
            </div>
            <div className={styles.paymentMain}>
              <div className={styles.paymentTitle}>
                <h3>{commitment.name}</h3>
                <span className={`${styles.statusBadge} ${styles[`status${status[0].toUpperCase()}${status.slice(1)}`]}`}>{statusLabel(status)}</span>
              </div>
              <p>{commitmentCategoryLabels[commitment.category]} · {commitmentFrequencyLabels[normaliseFrequency(commitment)]}</p>
              <div className={styles.paymentMeta}>
                {commitment.proof_image_path && <span><FileCheck2 aria-hidden="true" /> Proof attached</span>}
                {occurrence.amount_is_estimate && <span>Estimated amount</span>}
              </div>
            </div>
            <div className={styles.paymentAmount}>
              <strong>{money.format(Number(occurrence.amount))}</strong>
              <small>Due {formatDueDate(occurrence.due_date)}</small>
            </div>
            <div className={styles.rowActions}>
              {status === "paid" ? (
                <button type="button" className={styles.undoButton} disabled={pending} onClick={() => void onPaidChange(occurrence, false)}>
                  {pending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <RotateCcw aria-hidden="true" />} Undo
                </button>
              ) : (
                <button type="button" className={styles.paidButton} disabled={pending} onClick={() => void onPaidChange(occurrence, true)}>
                  {pending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Check aria-hidden="true" />} Mark paid
                </button>
              )}
              <button type="button" className={styles.iconButton} onClick={() => onEdit(commitment)} aria-label={`Edit ${commitment.name}`}>
                <Pencil aria-hidden="true" />
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

type ScheduleListProps = {
  commitments: Commitment[];
  pendingAction: string;
  onEdit: (commitment: Commitment) => void;
  onArchive: (commitment: Commitment) => Promise<void>;
  onAdd: () => void;
};

function ScheduleList({ commitments, pendingAction, onEdit, onArchive, onAdd }: ScheduleListProps) {
  if (!commitments.length) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}><Clock3 aria-hidden="true" /></div>
        <h2>No commitment schedules yet</h2>
        <p>Create a one-time or recurring payment schedule. You can add proof now or later.</p>
        <button type="button" className={styles.secondaryButton} onClick={onAdd}><Plus aria-hidden="true" /> Add commitment</button>
      </div>
    );
  }

  return (
    <div className={styles.scheduleList}>
      {commitments.map((commitment) => {
        const archiving = pendingAction === `archive:${commitment.commitment_id}`;
        return (
          <article className={styles.scheduleRow} key={commitment.commitment_id}>
            <div className={styles.scheduleIcon}><ReceiptText aria-hidden="true" /></div>
            <div className={styles.scheduleMain}>
              <h3>{commitment.name}</h3>
              <p>{commitmentCategoryLabels[commitment.category]}</p>
              <span>{commitmentFrequencyLabels[normaliseFrequency(commitment)]} · First due {formatDueDate(commitment.due_date)}</span>
            </div>
            <div className={styles.scheduleAmount}>
              <strong>{money.format(Number(commitment.amount))}</strong>
              <small>{commitment.amount_is_estimate ? "Usual amount" : "Scheduled amount"}</small>
            </div>
            <div className={styles.scheduleActions}>
              <button type="button" onClick={() => onEdit(commitment)}><Pencil aria-hidden="true" /> Edit</button>
              <button type="button" className={styles.archiveButton} onClick={() => void onArchive(commitment)} disabled={archiving}>
                {archiving ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Trash2 aria-hidden="true" />} Archive
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
