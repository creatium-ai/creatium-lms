import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type UnitScope } from '../../unit-scope.js';
import { enrolledIn } from '../course-scope.js';
import { findGradedCourse } from '../graded-lessons.js';
import { isAt } from '../played.js';
import { countedInReports } from '../progress-counts.js';

const { attempts, enrolments, gradeCorrections, handIns, users } = schema;

/** One person's score in one lesson. The course's own id is the lesson of one without lessons. */
export interface LessonOfPerson {
  scope: UnitScope;
  courseId: string;
  userId: string;
  lessonId: string;
}

export type CorrectionRow = typeof gradeCorrections.$inferSelect & {
  /** Null when that person has no name, or is no longer there. */
  byName: string | null;
};

/**
 * `not_started`: they did not open the lesson, or not since they began to renew their certificate.
 * `not_accepted`: what they handed in waits, or nothing came. The review gives that score.
 */
export type NotYet = 'not_started' | 'not_accepted';

export interface LessonToCorrect {
  enrolmentId: string;
  /** Null for a lesson they did not open. */
  attemptId: string | null;
  notYet: NotYet | null;
  /** The newest first. */
  corrections: CorrectionRow[];
}

/** For a join of `grade_corrections` with `attempts`: the one that counts. */
export const isNewestCorrection = sql`${gradeCorrections.number} = (
  select max(newer.number) from grade_corrections newer where newer.attempt_id = ${attempts.id})`;

/** The attempt of the round that runs, or else the newest one that a renewal set aside. */
const attemptAt = (db: Database, enrolmentId: string, itemId: string | null) =>
  db
    .select({ id: attempts.id, number: attempts.number })
    .from(attempts)
    .where(
      and(
        eq(attempts.enrolmentId, enrolmentId),
        itemId === null ? and(isNull(attempts.itemId), isNull(attempts.pastItemId)) : isAt(itemId),
      ),
    )
    .orderBy(desc(attempts.number))
    .limit(1);

/** Work can be handed in again until it is accepted, and its score is given with the review. */
async function isOpenWork(db: Database, attemptId: string, itemId: string | null) {
  const [found] = await db
    .select({
      kind: schema.courseItems.kind,
      decision: sql<string | null>`(select h.decision from ${handIns} h
        where h.attempt_id = ${attemptId}::uuid order by h.number desc limit 1)`,
    })
    .from(schema.courseItems)
    .where(itemId === null ? sql`false` : eq(schema.courseItems.id, itemId));
  return found?.kind === 'assignment' && found.decision !== 'accept';
}

const correctionsOf = (db: Database, organisationId: string, attemptId: string) =>
  db
    .select({ row: gradeCorrections, byName: users.displayName })
    .from(gradeCorrections)
    .leftJoin(users, eq(users.id, gradeCorrections.correctedBy))
    .where(
      and(
        eq(gradeCorrections.organisationId, organisationId),
        eq(gradeCorrections.attemptId, attemptId),
      ),
    )
    .orderBy(desc(gradeCorrections.number));

/**
 * The score someone can correct, with every correction of it. Undefined for a person, a course or
 * a lesson that the gradebook of this reader does not have.
 */
export async function findLessonToCorrect(
  db: Database,
  { scope, courseId, userId, lessonId }: LessonOfPerson,
): Promise<LessonToCorrect | undefined> {
  const course = await findGradedCourse(db, scope, courseId);
  const [enrolment] = await db
    .select({ id: enrolments.id })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(enrolments.courseId, courseId),
        eq(enrolments.userId, userId),
        eq(enrolments.organisationId, scope.organisationId),
        countedInReports,
        enrolledIn(scope),
      ),
    );
  if (!enrolment || !course?.lessons.some(({ id }) => id === lessonId)) {
    return undefined;
  }
  const itemId = lessonId === courseId ? null : lessonId;
  const [attempt] = await attemptAt(db, enrolment.id, itemId);
  if (!attempt) {
    const nothing = { attemptId: null, notYet: 'not_started' as const, corrections: [] };
    return { enrolmentId: enrolment.id, ...nothing };
  }
  const rows = await correctionsOf(db, scope.organisationId, attempt.id);
  const openWork = (await isOpenWork(db, attempt.id, itemId)) ? ('not_accepted' as const) : null;
  return {
    enrolmentId: enrolment.id,
    attemptId: attempt.id,
    notYet: attempt.number < 0 ? 'not_started' : openWork,
    corrections: rows.map(({ row, byName }) => ({ ...row, byName })),
  };
}
