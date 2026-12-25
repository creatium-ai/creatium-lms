import { LEARNERS_FILE_ROWS } from '@open-lms/contracts';
import { teamNamesOf, type CourseLearnersRequest, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { learnersCsv } from './learners-csv.js';
import { learnersPage } from './learners-page.js';

const TOO_MANY = `One file holds up to ${LEARNERS_FILE_ROWS.toLocaleString('en-US')} people. Choose fewer with the status filter.`;

/** All the learners asked for as one file, and how many they are. Refused rather than cut short. */
export async function learnersFile(
  db: Database,
  asked: Pick<CourseLearnersRequest, 'scope' | 'courseId' | 'status'>,
): Promise<{ csv: string; rows: number }> {
  const { items, nextCursor } = await learnersPage(db, { ...asked, limit: LEARNERS_FILE_ROWS });
  if (nextCursor !== null) {
    throw new ApiError('query_too_broad', TOO_MANY);
  }
  const people = items.map(({ userId }) => userId);
  const teams = await teamNamesOf(db, asked.scope, people);
  const learners = items.map((item) => ({ ...item, teams: teams.get(item.userId) ?? [] }));
  return { csv: learnersCsv(learners), rows: learners.length };
}
