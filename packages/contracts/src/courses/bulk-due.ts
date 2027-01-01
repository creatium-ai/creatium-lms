import { z } from 'zod';
import { OwnDueDate } from '../due-date.js';
import { LearnersWho } from './course-learners-query.js';

export const BULK_DUE_LIMITS = {
  /** People named one by one. */
  people: 500,
  /** People one change may move, all of them or none. */
  changes: 20_000,
} as const;

/** People named one by one, or everyone in the list of learners that a filter leaves. */
const Who = z.union([
  z.strictObject({ people: z.array(z.guid()).min(1).max(BULK_DUE_LIMITS.people) }),
  LearnersWho,
]);

/**
 * One due date, or none, for many people of a course. It is each person's own date, so only someone
 * enrolled by hand has one to change.
 */
export const BulkDueCheckBody = z.strictObject({ due: OwnDueDate, who: Who });
export type BulkDueCheckBody = z.infer<typeof BulkDueCheckBody>;

const people = z.number().int().nonnegative();

/** Who keeps the date they have, each person under the first reason that is true of them. */
export const BulkDueLeft = z.object({
  /** Named one by one, and not enrolled any more. */
  notEnrolled: people,
  finished: people,
  accessEnded: people,
  /** Only a group, team, finished course or learning path gives them the course. */
  dueElsewhere: people,
  alreadySo: people,
  /** Their access would end before the new date. */
  accessEndsBefore: people,
});
export type BulkDueLeft = z.infer<typeof BulkDueLeft>;

/**
 * How many of those who get the date as their own have an earlier one from a group, team or finished
 * course. The earliest counts, so their due date is not the new one. When the date is taken away,
 * those who have any from there.
 */
const keepEarlier = people;

/** What the change would do now. `seen` goes back with it, so that nothing else is done. */
export const BulkDueCheck = z.object({
  changes: people,
  keepEarlier,
  left: BulkDueLeft,
  seen: z.string(),
});
export type BulkDueCheck = z.infer<typeof BulkDueCheck>;

export const BulkDueBody = BulkDueCheckBody.extend({ seen: z.string().min(1).max(128) });
export type BulkDueBody = z.infer<typeof BulkDueBody>;

/** Sent once more, it finds nobody left to change: then `changed` is 0. */
export const BulkDueSaved = z.object({ changed: people, keepEarlier, left: BulkDueLeft });
export type BulkDueSaved = z.infer<typeof BulkDueSaved>;

/** Where a 409 says that people or their dates are not what the check said. */
export const BULK_DUE_CHANGED = 'body.seen';
/** Where a 400 says that these are more people than one change may move. */
export const BULK_DUE_TOO_MANY = 'body.who';
