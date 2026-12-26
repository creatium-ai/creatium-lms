import { and, asc, eq } from 'drizzle-orm';
import { courses, enrolments, personSortName, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { enrolledIn } from './course-scope.js';
import { learnerRows, toLearner, type LearnerProgress } from './learner-rows.js';
import { standsAs, type LearnerStatus } from './learner-status.js';

export interface AllLearnersRequest {
  scope: UnitScope;
  /** Only the people of this unit and the units below it. */
  unitId?: string;
  /** Everyone without it. */
  status?: LearnerStatus;
  limit: number;
}

export interface LearnerOfCourse extends LearnerProgress {
  course: { id: string; title: string };
}

const onePersonAfterTheOther = [
  asc(personSortName),
  asc(users.id),
  asc(courses.title),
  asc(courses.id),
];

/**
 * How each person in scope stands in each course they are or were enrolled in. Which ones are left
 * out above the limit is not said: it is for a reader who then takes none.
 */
export async function listAllLearners(
  db: Database,
  { scope, unitId, status, limit }: AllLearnersRequest,
): Promise<LearnerOfCourse[]> {
  const where = and(
    eq(enrolments.organisationId, scope.organisationId),
    enrolledIn(scope, unitId),
    standsAs(status),
  );
  const rows = await learnerRows(db, { where, limit }, onePersonAfterTheOther);
  return rows.map((row) => ({ ...toLearner(row), course: row.course }));
}
