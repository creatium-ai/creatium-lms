import { type CourseListQuery } from '@open-lms/contracts';
import { countCourses, listCourses, type Database, type UnitScope } from '@open-lms/db';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { describeCourses } from './course-answers.js';
import { CourseListKey } from './course-shapes.js';

type CoursePageQuery = Omit<CourseListQuery, 'mine'> & { madeBy?: string };

/** Whose courses `mine` means is never in the request: it is whoever signed in to send it. */
export const askedBy = (
  personId: string,
  { mine, ...query }: CourseListQuery,
): CoursePageQuery => ({ ...query, madeBy: mine ? personId : undefined });

/** One page of the organisation's courses, or of those people in a scope are enrolled in. */
export async function coursePage(
  db: Database,
  organisationId: string,
  query: CoursePageQuery,
  learnersIn?: UnitScope,
) {
  const { cursor, limit, total: isCounted, ...asked } = query;
  const filter = { ...asked, organisationId, learnersIn };
  const after = decodeCursor(CourseListKey, cursor);
  const page = await listCourses(db, { ...filter, after, limit });
  const items = await describeCourses(db, organisationId, page.items);
  // After the list, not beside it: a page holds one connection of the pool, never two.
  const total = isCounted ? await countCourses(db, filter) : undefined;
  return { items, nextCursor: encodeCursor(page.next), total };
}
