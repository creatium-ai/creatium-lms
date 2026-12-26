import { type Transaction } from '../audit.js';
import { duePassed } from '../learning-paths/assignments.js';

/** The instant access is to end, or null for no end, and the one the sender saw there. */
export interface EndChange {
  at: Date | null;
  was: Date | null;
}

/** A due date asked for, and the one the sender saw there. Without `was` it is written as sent. */
interface DueChange {
  at: Date | null;
  was?: Date | null;
}

/**
 * `end_moved` and `due_moved`: it was changed since the sender saw it. `end_before_due` and
 * `due_after_end`: the person's own due date would fall past their end, by the end or by the due
 * date moving.
 */
export type EndRefusal =
  'end_passed' | 'end_moved' | 'due_moved' | 'end_before_due' | 'due_after_end';

/** A person's own two dates. */
export interface Days {
  dueAt: Date | null;
  endsAt: Date | null;
}

export const sameInstant = (one: Date | null, other: Date | null): boolean =>
  one?.getTime() === other?.getTime();

export const hasPassed = (tx: Transaction, at: Date | null | undefined): Promise<boolean> =>
  duePassed(tx, at ? { kind: 'fixed', at: at.toISOString() } : { kind: 'none' });

/** Asking for the day that is there already is a retry, whatever the sender last saw. */
const movedSince = (current: Date | null, { at, was }: DueChange): boolean =>
  was !== undefined && !sameInstant(at, current) && !sameInstant(was, current);

async function whyNotMoved(
  tx: Transaction,
  current: Date | null,
  end: EndChange,
): Promise<EndRefusal | undefined> {
  if (movedSince(current, end)) {
    return 'end_moved';
  }
  return (await hasPassed(tx, end.at)) ? 'end_passed' : undefined;
}

const fallsPast = ({ dueAt, endsAt }: Days): boolean =>
  dueAt !== null && endsAt !== null && dueAt > endsAt;

/** The dates a caller names. What is left out stays as it is. */
export interface AskedDays {
  dueAt?: Date | null;
  /** The due date the sender saw. Left out, `dueAt` is written whatever is there. */
  dueWas?: Date | null;
  end?: EndChange;
}

const dueMovedSince = (current: Days, { dueAt, dueWas }: AskedDays): boolean =>
  dueAt !== undefined && movedSince(current.dueAt, { at: dueAt, was: dueWas });

/** The dates an enrolment held by the caller is to have, or why it may not have them. */
export async function nextDays(
  tx: Transaction,
  current: Days,
  asked: AskedDays,
): Promise<Days | EndRefusal> {
  if (dueMovedSince(current, asked)) {
    return 'due_moved';
  }
  const { dueAt, end } = asked;
  const next = {
    dueAt: dueAt === undefined ? current.dueAt : dueAt,
    endsAt: end ? end.at : current.endsAt,
  };
  if (end && !sameInstant(end.at, current.endsAt)) {
    const why = await whyNotMoved(tx, current.endsAt, end);
    return why ?? (fallsPast(next) ? 'end_before_due' : next);
  }
  const movesDue = !sameInstant(next.dueAt, current.dueAt);
  return movesDue && fallsPast(next) ? 'due_after_end' : next;
}
