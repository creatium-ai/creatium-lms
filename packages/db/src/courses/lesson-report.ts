import { and, asc, countDistinct, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  attempts,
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
import { attemptItemId } from './played.js';
import { countedInReports } from './progress-counts.js';

interface LessonRequest extends Among {
  scope: UnitScope;
  courseId: string;
  status?: LearnerStatus;
}

interface LessonCounts {
  started: number;
  finished: number;
}

const UNTOUCHED: LessonCounts = { started: 0, finished: 0 };

// As in the course counts, only current enrollments of people who have not been deactivated.
const counted = (db: Database, { scope, courseId, status, ...among }: LessonRequest) =>
  db
    .select({ id: enrolments.id })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(enrolments.organisationId, scope.organisationId),
        eq(enrolments.courseId, courseId),
        countedInReports,
        enrolledAmong(scope, among),
        standsAs(status),
      ),
    );

// Someone is enrolled once in a course, so enrolments are people here. What was reached before a
// renewal still counts, which can make several attempts of one enrolment.
const REACHED = {
  started: countDistinct(attempts.enrolmentId),
  finished: countDistinct(
    sql`case when ${attempts.completedAt} is not null then ${attempts.enrolmentId} end`,
  ),
};

// Starting from the lessons spares a read of the attempts at every other course.
async function countsOfItems(db: Database, request: LessonRequest, itemIds: string[]) {
  const atThem = or(inArray(attempts.itemId, itemIds), inArray(attempts.pastItemId, itemIds));
  const rows = await db
    .select({ itemId: attemptItemId, ...REACHED })
    .from(attempts)
    .where(and(atThem, inArray(attempts.enrolmentId, counted(db, request))))
    .groupBy(attemptItemId);
  return new Map(rows.map(({ itemId, ...counts }) => [itemId, counts]));
}

// Only a course with its own content uses the attempt without an item.
async function countsOfCourse(db: Database, request: LessonRequest): Promise<LessonCounts> {
  const [counts] = await db
    .select(REACHED)
    .from(attempts)
    .where(and(isNull(attemptItemId), inArray(attempts.enrolmentId, counted(db, request))));
  return counts;
}

const lessonRows = (db: Database, { scope, courseId }: LessonRequest) =>
  db
    .select({
      courseTitle: courses.title,
      kind: courses.kind,
      id: courseItems.id,
      title: courseItems.title,
      moduleTitle: courseModules.title,
    })
    .from(courses)
    .leftJoin(courseItems, and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt)))
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, scope.organisationId),
        notDeleted,
        courseInScope(scope, courses.id),
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position))
    .limit(MAX_COURSE_ITEMS);

/** Keep untouched lessons and distinguish an empty course from one outside the reader's scope. */
export async function lessonReport(db: Database, request: LessonRequest) {
  const rows = await lessonRows(db, request);
  if (rows.length === 0) {
    return undefined;
  }
  const items = rows.flatMap(({ id, title, moduleTitle, courseTitle }) =>
    id === null ? [] : [{ id, title: title ?? courseTitle, moduleTitle }],
  );
  if (items.length > 0) {
    const ids = items.map(({ id }) => id);
    const counts = await countsOfItems(db, request, ids);
    return items.map((item) => ({ ...item, ...(counts.get(item.id) ?? UNTOUCHED) }));
  }
  const [{ kind, courseTitle: title }] = rows;
  if (kind === null) {
    return [];
  }
  const own = { id: request.courseId, title, moduleTitle: null };
  return [{ ...own, ...(await countsOfCourse(db, request)) }];
}
