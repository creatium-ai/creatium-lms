import { and, asc, countDistinct, eq, isNull, sql } from 'drizzle-orm';
import { courseInScope, enrolledAmong } from '../../../courses/course-scope.js';
import { type lessonReport } from '../../../courses/lesson-report.js';
import { standsAs } from '../../../courses/learner-status.js';
import { attemptItemId } from '../../../courses/played.js';
import { countedInReports } from '../../../courses/progress-counts.js';
import {
  attempts,
  courseItems,
  courseModules,
  courses,
  enrolments,
  users,
} from '../../../schema.js';
import { type Database } from '../../../sign-in.js';

type Request = Parameters<typeof lessonReport>[1];

/** The lesson report as one statement over every attempt, as it was before. */
export async function lessonReportBefore(db: Database, request: Request) {
  const { scope, courseId, status, ...among } = request;
  const counts = db
    .select({
      itemId: attemptItemId.as('item_id'),
      started: countDistinct(enrolments.userId).as('started'),
      finished: countDistinct(
        sql`case when ${attempts.completedAt} is not null then ${enrolments.userId} end`,
      ).as('finished'),
    })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(attempts, eq(attempts.enrolmentId, enrolments.id))
    .where(
      and(
        eq(enrolments.organisationId, scope.organisationId),
        eq(enrolments.courseId, courseId),
        countedInReports,
        enrolledAmong(scope, among),
        standsAs(status),
      ),
    )
    .groupBy(attemptItemId)
    .as('counts');
  const shown = and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt));
  const rows = await db
    .select({
      courseTitle: courses.title,
      kind: courses.kind,
      id: courseItems.id,
      title: courseItems.title,
      moduleTitle: courseModules.title,
      started: counts.started,
      finished: counts.finished,
    })
    .from(courses)
    .leftJoin(courseItems, shown)
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(counts, sql`${counts.itemId} is not distinct from ${courseItems.id}`)
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, scope.organisationId),
        isNull(courses.deletedAt),
        courseInScope(scope, courses.id),
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  if (rows.length === 0) {
    return undefined;
  }
  return rows
    .filter(({ id, kind }) => id !== null || kind !== null)
    .map((row) => ({
      id: row.id ?? courseId,
      title: row.title ?? row.courseTitle,
      moduleTitle: row.moduleTitle,
      started: row.started ?? 0,
      finished: row.finished ?? 0,
    }));
}
