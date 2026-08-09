export const INCOME_DUPLICATE_WINDOW_DAYS = 1;

export type IncomeDuplicateCandidate = {
  income_id: string;
  amount: number;
  occurred_on: string;
};

export type IncomeDuplicateInput = Pick<IncomeDuplicateCandidate, "amount" | "occurred_on">;

function parseIsoDate(date: string): Date {
  const parsed = new Date(`${date}T00:00:00.000Z`);

  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("occurred_on must use a valid YYYY-MM-DD date");
  }

  return parsed;
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Returns the inclusive date range used to look up possible duplicate income records. */
export function incomeDuplicateDateRange(
  occurredOn: string,
  windowDays = INCOME_DUPLICATE_WINDOW_DAYS,
): { from: string; to: string } {
  const date = parseIsoDate(occurredOn);
  const offset = windowDays * 24 * 60 * 60 * 1000;

  return {
    from: formatIsoDate(new Date(date.getTime() - offset)),
    to: formatIsoDate(new Date(date.getTime() + offset)),
  };
}

/**
 * Deterministic duplicate check: same amount and received within +/- one day.
 * The caller is responsible for only supplying records from the current user.
 */
export function findPossibleIncomeDuplicate(
  input: IncomeDuplicateInput,
  candidates: readonly IncomeDuplicateCandidate[],
): string | null {
  const { from, to } = incomeDuplicateDateRange(input.occurred_on);

  return (
    candidates.find(
      (candidate) =>
        candidate.amount === input.amount &&
        candidate.occurred_on >= from &&
        candidate.occurred_on <= to,
    )?.income_id ?? null
  );
}
