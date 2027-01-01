import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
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
import { notDeleted } from './not-deleted.js';
import { standingAttempt } from './played.js';

interface HistoryRequest {
  scope: UnitScope;
  courseId: string;
  userId: string;
}

// Only a course without modules uses the course attempt as a lesson, as in the learner outline.
const lessonAttempt = or(
  and(courses.hasModules, standingAttempt(sql`${courseItems.id}`)),
  and(eq(courses.hasModules, false), standingAttempt(sql`null`)),
);

/** The mark that counts, or else the newest of those a renewal set aside. */
const standingMark = sql`${lessonMarks.id} = (
  select m.id from lesson_marks m
  where m.enrolment_id = ${enrolments.id} and m.item_id = ${courseItems.id}
  order by m.set_aside_at desc nulls first limit 1)`;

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
  isPastAttempt: sql<boolean>`coalesce(${attempts.number} < 0, false)`,
  mark: {
    id: lessonMarks.id,
    reason: lessonMarks.reason,
    markedAt: lessonMarks.markedAt,
  },
  isPastMark: sql<boolean>`${lessonMarks.setAsideAt} is not null`,
  byName: users.displayName,
};

type Row = { [Key in 'isPastAttempt' | 'isPastMark']: boolean } & {
  attempt: { completedAt: Date | null } | null;
  mark: object | null;
};

/** What there is to tell is from before they renewed their certificate: the lesson is to do again. */
function isEarlier({ attempt, mark, isPastAttempt, isPastMark }: Row): boolean {
  const isDoneNow =
    (mark !== null && !isPastMark) || (!isPastAttempt && Boolean(attempt?.completedAt));
  return !isDoneNow && (isPastMark || isPastAttempt);
}

/** Current lessons in course order. Undefined for an enrollment outside the reader's scope. */
export async function lessonHistory(db: Database, { scope, courseId, userId }: HistoryRequest) {
  const rows = await db
    .select(COLUMNS)
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(courseItems, and(eq(courseItems.courseId, courses.id), isNull(courseItems.removedAt)))
    .leftJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(attempts, lessonAttempt)
    .leftJoin(lessonMarks, standingMark)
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
  return rows.flatMap((row) => {
    const { course, item, attempt, mark, byName } = row;
    const lesson = course.hasModules ? item : course.kind && course;
    return lesson
      ? [
          {
            ...{ id: lesson.id, title: lesson.title, attempt },
            mark: mark && { ...mark, byName },
            ...(isEarlier(row) ? { earlier: true as const } : {}),
          },
        ]
      : [];
  });
}
