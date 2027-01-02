import { and, asc, eq, type SQL } from 'drizzle-orm';
import { courses, enrolments, personSortName, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { enrolledAmong, type Among } from './course-scope.js';
import { learnerRows, toLearner, type LearnerProgress, type LearnerRow } from './learner-rows.js';
import { standsAs, type LearnerStatus } from './learner-status.js';

/** Only the people of a unit and the units below it, or of a group. */
export interface AllLearnersRequest extends Among {
  scope: UnitScope;
  /** Every course without it. */
  courseId?: string;
  /** Everyone without it. */
  status?: LearnerStatus;
  limit: number;
}

export interface LearnerOfCourse extends LearnerProgress {
  course: { id: string; title: string };
}

export const onePersonAfterTheOther = [
  asc(personSortName),
  asc(users.id),
  asc(courses.title),
  asc(courses.id),
];

/** For a read of `enrolments`. */
export const ofAllCourses = ({
  scope,
  courseId,
  status,
  ...among
}: Omit<AllLearnersRequest, 'limit'>): SQL | undefined =>
  and(
    eq(enrolments.organisationId, scope.organisationId),
    courseId === undefined ? undefined : eq(enrolments.courseId, courseId),
    enrolledAmong(scope, among),
    standsAs(status),
  );

export const toLearnerOfCourse = (row: LearnerRow): LearnerOfCourse => ({
  ...toLearner(row),
  course: row.course,
});

/**
 * How each person in scope stands in each course they are or were enrolled in. Which ones are left
 * out above the limit is not said: it is for a reader who then takes none.
 */
export async function listAllLearners(
  db: Database,
  { limit, ...asked }: AllLearnersRequest,
): Promise<LearnerOfCourse[]> {
  const where = ofAllCourses(asked);
  const rows = await learnerRows(db, { where, limit }, onePersonAfterTheOther);
  return rows.map(toLearnerOfCourse);
}
