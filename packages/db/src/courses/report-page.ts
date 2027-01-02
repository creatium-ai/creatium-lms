import { and, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { courses, enrolments, personSortName, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { learnerRows } from './learner-rows.js';
import { notDeleted } from './not-deleted.js';
import {
  ofAllCourses,
  onePersonAfterTheOther,
  toLearnerOfCourse,
  type AllLearnersRequest,
  type LearnerOfCourse,
} from './learners-of-all.js';
import { type Page } from './paging.js';

/** Where a line stands in the list of every person and course. */
export interface ReportPosition {
  sortName: string;
  userId: string;
  title: string;
  courseId: string;
}

const POSITION = {
  sortName: personSortName,
  userId: users.id,
  title: courses.title,
  courseId: courses.id,
};

/**
 * Where this person and course stand now, whether the person is still in it or not. Undefined when
 * one of them is gone, or is in another company.
 */
export async function reportPosition(
  db: Database,
  organisationId: string,
  { userId, courseId }: Pick<ReportPosition, 'userId' | 'courseId'>,
): Promise<ReportPosition | undefined> {
  const rows = await db
    .select(POSITION)
    .from(users)
    .innerJoin(courses, and(eq(courses.id, courseId), notDeleted))
    .where(
      and(
        eq(users.id, userId),
        eq(users.organisationId, organisationId),
        eq(courses.organisationId, organisationId),
      ),
    );
  return rows.at(0);
}

const beyond = ({ sortName, userId, title, courseId }: ReportPosition): SQL =>
  sql`(${personSortName}, ${users.id}, ${courses.title}, ${courses.id})
    > (${sortName}::text, ${userId}::uuid, ${title}::text, ${courseId}::uuid)`;

/** How many lines `listAllLearners` has without a limit. */
export async function countAllLearners(
  db: Database,
  asked: Omit<AllLearnersRequest, 'limit'>,
): Promise<number> {
  const rows = await db
    .select({ lines: count() })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(ofAllCourses(asked));
  return rows[0].lines;
}

/** One page of `listAllLearners`, in the same order. */
export async function pageOfAllLearners(
  db: Database,
  { after, limit, ...asked }: AllLearnersRequest & { after?: ReportPosition },
): Promise<Page<LearnerOfCourse, ReportPosition>> {
  const places = await db
    .select({ enrolmentId: enrolments.id, place: POSITION })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(and(ofAllCourses(asked), after && beyond(after)))
    .orderBy(...onePersonAfterTheOther)
    .limit(limit + 1);
  const shown = places.slice(0, limit);
  if (shown.length === 0) {
    return { items: [], next: null };
  }
  const where = and(
    eq(enrolments.organisationId, asked.scope.organisationId),
    inArray(
      enrolments.id,
      shown.map(({ enrolmentId }) => enrolmentId),
    ),
  );
  const rows = await learnerRows(db, { where, limit }, onePersonAfterTheOther);
  const next = places.length > limit ? (shown.at(-1)?.place ?? null) : null;
  return { items: rows.map(toLearnerOfCourse), next };
}
