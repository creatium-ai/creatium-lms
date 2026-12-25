// The learners of a course by how they stand, and as a file. Enough of the real file to tell who
// is in it.
import { LearnersFileQuery, type LearnerStatus } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';

const HEADER = 'Name,Team,Status,Enrolled (UTC),Due (UTC),Late,Finished (UTC),Score';

const STANDS: Readonly<Record<LearnerStatus, (row: Enrolled) => boolean>> = {
  all: () => true,
  finished: (row) => row.removedAt === null && row.completedAt !== null,
  late: (row) => row.overdue,
  not_finished: (row) => row.removedAt === null && row.completedAt === null,
};

const lineOf = (row: Enrolled): string =>
  [
    row.displayName ?? row.email,
    '',
    row.completedAt === null ? 'In progress' : 'Finished',
    row.enrolledAt.slice(0, 10),
    row.dueAt?.slice(0, 10) ?? '',
    row.overdue ? 'Yes' : 'No',
    row.completedAt?.slice(0, 10) ?? '',
    '',
  ]
    .map((cell) => `"${cell}"`)
    .join(',');

const ASKED = ['status', 'unitId', 'groupId'] as const;

/** The rows the status leaves, or why the query is refused. */
export function standing(rows: Enrolled[], query: URLSearchParams): Enrolled[] | Answer {
  const asked = ASKED.map((name) => [name, query.get(name) ?? undefined]);
  const read = LearnersFileQuery.safeParse(Object.fromEntries(asked));
  return read.success ? rows.filter(STANDS[read.data.status]) : failure('validation_failed');
}

export const fileOf = (rows: readonly Enrolled[]): Answer => ({
  status: 200,
  body: [HEADER, ...rows.map(lineOf), ''].join('\r\n'),
});
