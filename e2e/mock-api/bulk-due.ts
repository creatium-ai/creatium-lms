// One due date for many people of a course, as the real API does it: counted first, then all or none.
import {
  BULK_DUE_CHANGED,
  type BulkDueBody,
  type BulkDueCheckBody,
  type BulkDueLeft,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { dueProblem, ownDueOf } from './due-body.ts';

const isPast = (at: string | null | undefined): boolean =>
  typeof at === 'string' && Date.parse(at) <= Date.now();
const isSame = (one: string | null, other: string | null): boolean =>
  one === other || (one !== null && other !== null && Date.parse(one) === Date.parse(other));

function whyLeft(row: Enrolled, dueAt: string | null): keyof BulkDueLeft | null {
  if (row.completedAt !== null) {
    return 'finished';
  }
  if (isPast(row.endsAt)) {
    return 'accessEnded';
  }
  if (!row.byHand) {
    return 'dueElsewhere';
  }
  if (isSame(row.ownDueAt ?? null, dueAt)) {
    return 'alreadySo';
  }
  const endsBefore = dueAt !== null && row.endsAt && Date.parse(dueAt) > Date.parse(row.endsAt);
  return endsBefore ? 'accessEndsBefore' : null;
}

function weigh(listed: readonly Enrolled[], { due, who }: BulkDueCheckBody) {
  const dueAt = ownDueOf(due);
  const rows = listed.filter(({ removedAt }) => removedAt === null);
  const left: BulkDueLeft = {
    notEnrolled: 'people' in who ? who.people.length - rows.length : 0,
    ...{ finished: 0, accessEnded: 0, dueElsewhere: 0, alreadySo: 0, accessEndsBefore: 0 },
  };
  const changed = rows.filter((row) => {
    const why = whyLeft(row, dueAt);
    if (why !== null) {
      left[why] += 1;
    }
    return why === null;
  });
  const seen = JSON.stringify([dueAt, changed.length, changed.at(0)?.ownDueAt ?? null]);
  return { changed, left, seen, dueAt };
}

/** `rows` is who the body names or its filter leaves, as the lists show them. */
export function checkBulkDue(rows: readonly Enrolled[], body: BulkDueCheckBody): Answer {
  const { changed, left, seen } = weigh(rows, body);
  return (
    dueProblem(body.due, false) ?? { status: 200, body: { changes: changed.length, left, seen } }
  );
}

/** `save` writes the date to the enrollment itself. */
export function changeBulkDue(
  rows: readonly Enrolled[],
  body: BulkDueBody,
  save: (enrolmentId: string, dueAt: string | null) => void,
): Answer {
  const { changed, left, seen, dueAt } = weigh(rows, body);
  const problem = dueProblem(body.due, false);
  if (problem) {
    return problem;
  }
  if (changed.length > 0 && seen !== body.seen) {
    return failure('conflict', [{ path: BULK_DUE_CHANGED, message: 'mock: changed meanwhile' }]);
  }
  changed.forEach(({ enrolmentId }) => save(enrolmentId, dueAt));
  return { status: 200, body: { changed: changed.length, left } };
}
