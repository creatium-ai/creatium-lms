import { and, count, eq, inArray, isNull, ne } from 'drizzle-orm';
import { enrolments, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { enrolledIn } from './course-scope.js';

export interface CourseProgressCounts {
  learners: number;
  completed: number;
}

const NOBODY: CourseProgressCounts = { learners: 0, completed: 0 };

// Course and lesson reports retain progress after access ends. This does not grant course access.
export const countedInReports = and(isNull(enrolments.removedAt), ne(users.status, 'deactivated'));

/**
 * How many people in scope, or in one unit of it, are enrolled in each course now, and how many
 * of them completed it.
 * Removed enrolments and deactivated people are left out, as in the overview's completion rate.
 * That rate also leaves out unpublished courses; here each one shows the people it still has.
 * Every course asked for has an answer, one of another organisation included: nobody.
 */
export async function countCourseProgress(
  db: Database,
  scope: UnitScope,
  courseIds: readonly string[],
  unitId?: string,
): Promise<(courseId: string) => CourseProgressCounts> {
  if (courseIds.length === 0) {
    return () => NOBODY;
  }
  const rows = await db
    .select({
      courseId: enrolments.courseId,
      learners: count(),
      completed: count(enrolments.completedAt),
    })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(enrolments.organisationId, scope.organisationId),
        inArray(enrolments.courseId, [...courseIds]),
        countedInReports,
        enrolledIn(scope, unitId),
      ),
    )
    .groupBy(enrolments.courseId);
  const byCourse = new Map(
    rows.map(({ courseId, learners, completed }) => [courseId, { learners, completed }]),
  );
  return (courseId) => byCourse.get(courseId) ?? NOBODY;
}
