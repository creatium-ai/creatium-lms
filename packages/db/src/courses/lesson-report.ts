import { and, asc, countDistinct, eq, isNull, sql } from 'drizzle-orm';
import {
  courseItems,
  courseModules,
  courses,
  enrolments,
  MAX_COURSE_ITEMS,
  users,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { courseInScope, enrolledAmong, type Among } from './course-scope.js';
import { standsAs, type LearnerStatus } from './learner-status.js';
import { notDeleted } from './not-deleted.js';
import { countedInReports } from './progress-counts.js';

interface LessonRequest extends Among {
  scope: UnitScope;
  courseId: string;
  status?: LearnerStatus;
}

// What people did, and the lessons marked as completed by hand for them. Someone with both counts
// once. What was reached before a renewal still counts.
const REACHED = sql`(
  select enrolment_id, coalesce(item_id, past_item_id) as item_id,
    completed_at is not null as is_done from attempts
  union all
  select enrolment_id, item_id, true from lesson_marks) reached`;
const REACHED_ITEM = sql<string | null>`reached.item_id`;

// As in the course counts, only current enrollments of people who have not been deactivated.
function countsByItem(db: Database, { scope, courseId, status, ...among }: LessonRequest) {
  return db
    .select({
      itemId: REACHED_ITEM.as('item_id'),
      started: countDistinct(enrolments.userId).as('started'),
      finished: countDistinct(sql`case when reached.is_done then ${enrolments.userId} end`).as(
        'finished',
      ),
    })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(REACHED, sql`reached.enrolment_id = ${enrolments.id}`)
    .where(
      and(
        eq(enrolments.organisationId, scope.organisationId),
        eq(enrolments.courseId, courseId),
        countedInReports,
        enrolledAmong(scope, among),
        standsAs(status),
      ),
    )
    .groupBy(REACHED_ITEM)
    .as('counts');
}

function lessonRows(db: Database, request: LessonRequest) {
  const { scope, courseId } = request;
  const counts = countsByItem(db, request);
  return (
    db
      .select({
        courseTitle: courses.title,
        kind: courses.kind,
        id: courseItems.id,
        title: courseItems.title,
        itemKind: courseItems.kind,
        moduleTitle: courseModules.title,
        started: counts.started,
        finished: counts.finished,
      })
      .from(courses)
      .leftJoin(
        courseItems,
        and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt)),
      )
      .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
      // Only a course with its own content uses the attempt without an item.
      .leftJoin(counts, sql`${counts.itemId} is not distinct from ${courseItems.id}`)
      .where(
        and(
          eq(courses.id, courseId),
          eq(courses.organisationId, scope.organisationId),
          notDeleted,
          courseInScope(scope, courses.id),
        ),
      )
      .orderBy(asc(courseModules.position), asc(courseItems.position))
      .limit(MAX_COURSE_ITEMS)
  );
}

/** Keep untouched lessons and distinguish an empty course from one outside the reader's scope. */
export async function lessonReport(db: Database, request: LessonRequest) {
  const { courseId } = request;
  const rows = await lessonRows(db, request);
  if (rows.length === 0) {
    return undefined;
  }
  return rows.flatMap((row) => {
    if (row.id === null && row.kind === null) {
      return [];
    }
    return [
      {
        id: row.id ?? courseId,
        title: row.title ?? row.courseTitle,
        moduleTitle: row.moduleTitle,
        started: row.started ?? 0,
        finished: row.finished ?? 0,
        ...(row.itemKind === 'poll' && { poll: true as const }),
      },
    ];
  });
}
