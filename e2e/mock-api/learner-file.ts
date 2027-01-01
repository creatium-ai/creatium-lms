// The learners of a course by how they stand, and as a file. Enough of the real file to tell who
// is in it.
import { LearnersFileQuery, type LearnerStatus } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';

const WHO = ['Name', 'Team'];
const HOW_FAR = [
  ...['Status', 'Enrolled (UTC)', 'Due (UTC)', 'Late', 'Finished (UTC)', 'Score'],
  'Completed by hand',
];

const STANDS: Readonly<Record<LearnerStatus, (row: Enrolled) => boolean>> = {
  all: () => true,
  finished: (row) => row.removedAt === null && row.completedAt !== null,
  late: (row) => row.overdue,
  not_finished: (row) => row.removedAt === null && row.completedAt === null,
  not_started: (row) => row.removedAt === null && row.completedAt === null && row.attempt === null,
};

const whoOf = (row: Enrolled): string[] => [row.displayName ?? row.email ?? '', ''];
const howFarOf = (row: Enrolled): string[] => [
  row.completedAt === null ? 'In progress' : 'Finished',
  row.enrolledAt.slice(0, 10),
  row.dueAt?.slice(0, 10) ?? '',
  row.overdue ? 'Yes' : 'No',
  row.completionMark?.day ?? row.completedAt?.slice(0, 10) ?? '',
  '',
  row.completionMark ? 'Yes' : 'No',
];

export const csvOf = (header: readonly string[], rows: readonly string[][]): Answer => ({
  status: 200,
  body: [
    header.join(','),
    ...rows.map((cells) => cells.map((cell) => `"${cell}"`).join(',')),
    '',
  ].join('\r\n'),
});

const ASKED = ['status', 'unitId', 'groupId', 'courseGroupId', 'courseGroupSetId'] as const;

/** The rows the status leaves, or why the query is refused. */
export function standing(rows: Enrolled[], query: URLSearchParams): Enrolled[] | Answer {
  const asked = ASKED.map((name) => [name, query.get(name) ?? undefined]);
  const read = LearnersFileQuery.safeParse(Object.fromEntries(asked));
  return read.success ? rows.filter(STANDS[read.data.status]) : failure('validation_failed');
}

export const fileOf = (rows: readonly Enrolled[]): Answer =>
  csvOf(
    [...WHO, ...HOW_FAR],
    rows.map((row) => [...whoOf(row), ...howFarOf(row)]),
  );

/** The same of every course: by person, then by course, which stands after the team. */
export function fileOfAll(rows: readonly Enrolled[], titleOf: (row: Enrolled) => string): Answer {
  const lines = rows.map((row) => [...whoOf(row), titleOf(row), ...howFarOf(row)]);
  const byNameThenCourse = lines.sort(
    ([name, , title], [otherName, , otherTitle]) =>
      name.localeCompare(otherName) || title.localeCompare(otherTitle),
  );
  return csvOf([...WHO, 'Course', ...HOW_FAR], byNameThenCourse);
}
