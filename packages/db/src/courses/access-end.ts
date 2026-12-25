import { type Transaction } from '../audit.js';
import { duePassed } from '../learning-paths/assignments.js';

/** The instant access is to end, or null for no end, and the one the sender saw there. */
export interface EndChange {
  at: Date | null;
  was: Date | null;
}

/**
 * `end_moved`: it was changed since the sender saw it. `end_before_due` and `due_after_end`: the
 * person's own due date would fall past their end, by the end or by the due date moving.
 */
export type EndRefusal = 'end_passed' | 'end_moved' | 'end_before_due' | 'due_after_end';

/** A person's own two dates. */
export interface Days {
  dueAt: Date | null;
  endsAt: Date | null;
}

export const sameInstant = (one: Date | null, other: Date | null): boolean =>
  one?.getTime() === other?.getTime();

export const hasPassed = (tx: Transaction, at: Date | null | undefined): Promise<boolean> =>
  duePassed(tx, at ? { kind: 'fixed', at: at.toISOString() } : { kind: 'none' });

/** The dates an enrolment held by the caller is to have, or why it may not have them. */
export async function nextDays(
  tx: Transaction,
  current: Days,
  { dueAt, end }: { dueAt?: Date | null; end?: EndChange },
): Promise<Days | EndRefusal> {
  const next = {
    dueAt: dueAt === undefined ? current.dueAt : dueAt,
    endsAt: end ? end.at : current.endsAt,
  };
  // Asking for what is there already is a retry, whatever the sender last saw.
  const movesEnd = !sameInstant(next.endsAt, current.endsAt);
  if (movesEnd && !sameInstant(end!.was, current.endsAt)) {
    return 'end_moved';
  }
  if (movesEnd && (await hasPassed(tx, next.endsAt))) {
    return 'end_passed';
  }
  const moves = movesEnd || !sameInstant(next.dueAt, current.dueAt);
  if (moves && next.dueAt && next.endsAt && next.dueAt > next.endsAt) {
    return movesEnd ? 'end_before_due' : 'due_after_end';
  }
  return next;
}
