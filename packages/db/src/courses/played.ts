import { and, eq, isNull, or, type SQL, sql } from 'drizzle-orm';
import * as schema from '../schema.js';

const { attempts, courseItems, courses, enrolments } = schema;

/** The item an attempt is or was at: a renewal sets the ones before it aside. Null for the course's own. */
export const attemptItemId = sql<
  string | null
>`coalesce(${attempts.itemId}, ${attempts.pastItemId})`;

/** Any attempt at an item, also one set aside. Two conditions, so that each has its index. */
export const isAt = (itemId: string | typeof courseItems.id): SQL | undefined =>
  or(eq(attempts.itemId, itemId), eq(attempts.pastItemId, itemId));

/** Joins that item. The course's own attempt has none, so join it from the left. */
export const itemOfAttempt = eq(courseItems.id, attemptItemId);

/**
 * The attempt that says how one enrolment did in one lesson, or in the course itself for `null`:
 * the newest completed one, or else the newest. So what was reached before a renewal stands until
 * the lesson is completed again. For a read of `attempts` with `enrolments`.
 */
export const standingAttempt = (itemId: SQL): SQL => sql`${attempts.id} = (
  select a.id from attempts a where a.enrolment_id = ${enrolments.id}
    and coalesce(a.item_id, a.past_item_id) is not distinct from ${itemId}
    and (a.item_id is not null or a.number < 0 or not exists (select 1 from attempts later
      where later.enrolment_id = a.enrolment_id and later.item_id is null
        and later.number > a.number))
  order by a.completed_at is not null desc, a.number desc limit 1)`;

/** The kind an attempt plays now: its item's, or its course's. Null once the item was taken out. */
export const playedKind = sql<string | null>`case
  when ${attemptItemId} is null then ${courses.kind}
  when ${courseItems.removedAt} is null then ${courseItems.kind}
end`;

type Packages = typeof schema.cmi5Packages | typeof schema.scormPackages;

/** The packages of one item, or of a course without modules. Each has its own versions. */
export const packagesOf = (
  packages: Packages,
  courseId: string,
  itemId: string | null,
): SQL | undefined =>
  itemId === null
    ? and(eq(packages.courseId, courseId), isNull(packages.itemId))
    : eq(packages.itemId, itemId);
