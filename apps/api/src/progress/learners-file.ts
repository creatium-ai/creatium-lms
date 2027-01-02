import { LEARNERS_FILE_ROWS, type LearnerFileField } from '@open-lms/contracts';
import {
  listAllLearners,
  teamNamesOf,
  type AllLearnersRequest,
  type CourseLearnersRequest,
  type Database,
  type UnitScope,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { allLearnersCsv, learnersCsv } from './learners-csv.js';
import { learnersPage, progressPage } from './learners-page.js';

const MOST = LEARNERS_FILE_ROWS.toLocaleString('en-US');
const TOO_MANY = `One file holds up to ${MOST} people. Choose a team or a group, or fewer with the status filter.`;
const TOO_MANY_IN_ALL = `One file holds up to ${MOST} lines, one for each person and course. Choose a team, or only those who are late.`;

/** A file, and how many lines it has under its header. */
export interface LearnersFile {
  csv: string;
  rows: number;
}

/** Each learner with the names of their teams, as far as the reader may see those. */
export async function withTeams<T extends { userId: string }>(
  db: Database,
  scope: UnitScope,
  learners: readonly T[],
): Promise<(T & { teams: string[] })[]> {
  const people = [...new Set(learners.map(({ userId }) => userId))];
  const teams = await teamNamesOf(db, scope, people);
  return learners.map((learner) => ({ ...learner, teams: teams.get(learner.userId) ?? [] }));
}

/** All the learners asked for as one file. Refused rather than cut short. */
export async function learnersFile(
  db: Database,
  {
    fields,
    ...asked
  }: Omit<CourseLearnersRequest, 'after' | 'limit'> & {
    fields?: readonly LearnerFileField[];
  },
): Promise<LearnersFile> {
  const { items, nextCursor } = await learnersPage(db, { ...asked, limit: LEARNERS_FILE_ROWS });
  if (nextCursor !== null) {
    throw new ApiError('query_too_broad', TOO_MANY);
  }
  return { csv: learnersCsv(await withTeams(db, asked.scope, items), fields), rows: items.length };
}

/** The same for the learners of every course at once. */
export async function allLearnersFile(
  db: Database,
  asked: Omit<AllLearnersRequest, 'limit'>,
): Promise<LearnersFile> {
  const found = await listAllLearners(db, { ...asked, limit: LEARNERS_FILE_ROWS + 1 });
  if (found.length > LEARNERS_FILE_ROWS) {
    throw new ApiError('query_too_broad', TOO_MANY_IN_ALL);
  }
  const { items } = await progressPage(db, asked.scope, { items: found, next: null });
  return { csv: allLearnersCsv(await withTeams(db, asked.scope, items)), rows: items.length };
}
