// A course marked as completed by hand, as the real API does it: never over what the person did.
import type { MarkCompleteBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';

const MARKED_BY = 'Priya Shah';

/** What stops the change, or null once it is made. */
export function mark(row: Enrolled | undefined, { day, reason }: MarkCompleteBody): Answer | null {
  if (!row || row.removedAt !== null) {
    return failure('not_found');
  }
  if (row.completedAt !== null && !row.completionMark) {
    return failure('conflict');
  }
  const at = `${day}T10:00:00.000Z`;
  if (Date.parse(`${day}T00:00:00.000Z`) > Date.now()) {
    return failure('validation_failed', [{ path: 'body.day', message: 'mock: a day to come' }]);
  }
  row.completedAt = at;
  row.completionMark = { byName: MARKED_BY, reason, day };
  return null;
}

export function takeBack(row: Enrolled | undefined): Answer | null {
  if (!row || row.removedAt !== null) {
    return failure('not_found');
  }
  if (!row.completionMark) {
    return failure('conflict');
  }
  delete row.completionMark;
  row.completedAt = row.attempt?.completedAt ?? null;
  return null;
}
