// A course marked as completed by hand, as the real API does it: never over what the person did.
import type { MarkCompleteBody, UndoCompletionBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';

const MARKED_BY = 'Priya Shah';

type Seen = Pick<MarkCompleteBody, 'day' | 'reason'> | null;

const isSame = (one: Seen, other: Seen): boolean =>
  one?.day === other?.day && one?.reason === other?.reason;

// Today where clocks are furthest ahead of UTC, as in the real API: there it can be tomorrow's date.
const AHEAD_MS = 14 * 60 * 60 * 1000;
const latestDay = (): string => new Date(Date.now() + AHEAD_MS).toISOString().slice(0, 10);

const moved = (): Answer =>
  failure('conflict', [{ path: 'body.was', message: 'mock: changed meanwhile' }]);

/** What stops the change, or null once it is made. */
export function mark(row: Enrolled | undefined, sent: MarkCompleteBody): Answer | null {
  const { day, reason, was } = sent;
  if (!row || row.removedAt !== null) {
    return failure('not_found');
  }
  if (row.completedAt !== null && !row.completionMark) {
    return failure('conflict');
  }
  const now = row.completionMark ?? null;
  if (was !== undefined && !isSame(was, now) && !isSame(sent, now)) {
    return moved();
  }
  const at = `${day}T10:00:00.000Z`;
  if (day > latestDay()) {
    return failure('validation_failed', [{ path: 'body.day', message: 'mock: a day to come' }]);
  }
  row.completedAt = at;
  row.completionMark = { byName: MARKED_BY, reason, day };
  return null;
}

export function takeBack(row: Enrolled | undefined, { was }: UndoCompletionBody): Answer | null {
  if (!row || row.removedAt !== null) {
    return failure('not_found');
  }
  if (!row.completionMark) {
    return was ? null : failure('conflict');
  }
  if (was && !isSame(was, row.completionMark)) {
    return moved();
  }
  delete row.completionMark;
  row.completedAt = row.attempt?.completedAt ?? null;
  return null;
}
