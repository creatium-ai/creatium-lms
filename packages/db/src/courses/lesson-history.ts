import { and, asc, eq, isNull, or } from 'drizzle-orm';
import {
  attempts,
  courseItems,
  courseModules,
  courses,
  enrolments,
  lessonMarks,
  MAX_COURSE_ITEMS,
  users,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { enrolledIn } from './course-scope.js';
import { currentAttempt } from './my-course.js';
import { notDeleted } from './not-deleted.js';

interface HistoryRequest {
  scope: UnitScope;
  courseId: string;
  userId: string;
}

// Only a course without modules uses the course attempt as a lesson, as in the learner outline.
const lessonAttempt = or(
  and(eq(attempts.enrolmentId, enrolments.id), eq(attempts.itemId, courseItems.id)),
  and(eq(courses.hasModules, false), currentAttempt),
);

const COLUMNS = {
  course: {
    id: courses.id,
    title: courses.title,
    kind: courses.kind,
    hasModules: courses.hasModules,
  },
  item: { id: courseItems.id, title: courseItems.title },
  attempt: {
    startedAt: attempts.startedAt,
    lastActivityAt: attempts.lastActivityAt,
    completedAt: attempts.completedAt,
  },
  mark: {
    id: lessonMarks.id,
    reason: lessonMarks.reason,
    markedAt: lessonMarks.markedAt,
  },
  byName: users.displayName,
};

/** Current lessons in course order. Undefined for an enrollment outside the reader's scope. */
export async function lessonHistory(db: Database, { scope, courseId, userId }: HistoryRequest) {
  const rows = await db
    .select(COLUMNS)
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(courseItems, and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt)))
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(attempts, lessonAttempt)
    .leftJoin(
      lessonMarks,
      and(eq(lessonMarks.enrolmentId, enrolments.id), eq(lessonMarks.itemId, courseItems.id)),
    )
    .leftJoin(users, eq(users.id, lessonMarks.markedBy))
    .where(
      and(
        eq(enrolments.organisationId, scope.organisationId),
        eq(enrolments.courseId, courseId),
        eq(enrolments.userId, userId),
        enrolledIn(scope),
        notDeleted,
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position))
    .limit(MAX_COURSE_ITEMS);

  if (!rows.length) {
    return undefined;
  }
  return rows.flatMap(({ course, item, attempt, mark, byName }) => {
    const lesson = course.hasModules ? item : course.kind && course;
    return lesson
      ? [{ id: lesson.id, title: lesson.title, attempt, mark: mark && { ...mark, byName } }]
      : [];
  });
}
