import { and, eq, isNull, type SQL, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { isOpen } from './items/opening.js';
import { isShown, THE_ITEM } from './items/shown.js';

const { attempts, courseItems, courses } = schema;

/** Joins the item an attempt is at. The course's own attempt has none, so join it from the left. */
export const itemOfAttempt = eq(courseItems.id, attempts.itemId);

const kindWhile = (isThere: SQL) => sql<string | null>`case
  when ${attempts.itemId} is null then ${courses.kind}
  when ${isThere} then ${courseItems.kind}
end`;

/**
 * The kind an attempt plays now: its item's, or its course's. Null once learners do not see it, and
 * while it is closed.
 */
export const playedKind = kindWhile(
  sql`${isShown(THE_ITEM)} and ${isOpen(THE_ITEM, sql`enrolments`)}`,
);

/** The same for a report, which goes on telling of a hidden item. Null once it was taken out. */
export const reportedKind = kindWhile(sql`${courseItems.removedAt} is null`);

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
