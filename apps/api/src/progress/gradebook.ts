import { LEARNERS_FILE_ROWS } from '@open-lms/contracts';
import {
  findGradedCourse,
  listGradebookPeople,
  type Database,
  type GradebookRequest,
  type UnitScope,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { noSuchCourse } from '../routes/course-shapes.js';
import { withGrades } from './course-grades.js';
import { gradebookCsv } from './gradebook-csv.js';
import { type LearnersFile } from './learners-file.js';

const MOST = LEARNERS_FILE_ROWS.toLocaleString('en-US');

/** A page of the gradebook: five reads, however many people and lessons there are. */
export async function gradebookPage(db: Database, asked: GradebookRequest) {
  const course = await findGradedCourse(db, asked.scope, asked.courseId);
  if (!course) {
    throw noSuchCourse();
  }
  const { items, next } = await listGradebookPeople(db, asked);
  const people = await withGrades(db, asked.scope.organisationId, course, items);
  return { course, people, next };
}

/** Everyone in the gradebook as one file. Refused rather than cut short. */
export async function gradebookFile(
  db: Database,
  asked: { scope: UnitScope; courseId: string },
): Promise<LearnersFile> {
  const { course, people, next } = await gradebookPage(db, { ...asked, limit: LEARNERS_FILE_ROWS });
  if (next !== null) {
    throw new ApiError('query_too_broad', `One file holds up to ${MOST} people.`);
  }
  return { csv: gradebookCsv({ ...course, people }), rows: people.length };
}
