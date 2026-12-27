import { scorePercent, type LearnerProgress, type ReportedScore } from '@open-lms/contracts';
import { toCsv } from '../http/csv.js';

const NO_NAME = 'Name not given';
const DECIMALS = 2;
const DAY_LENGTH = 'YYYY-MM-DD'.length;

/** One person of the file, with the names of the teams that whoever takes it may see. */
export type LearnerOfFile = Omit<LearnerProgress, 'ownDueAt' | 'endsAt'> & {
  teams: readonly string[];
};
export type LearnerOfAllFile = LearnerOfFile & { course: { title: string } };

const dayOf = (at: string | null): string | null => at && at.slice(0, DAY_LENGTH);

/** For a mark by hand the day that was chosen: the time kept with it can be on the day before. */
const finishedOn = ({ completionMark, completedAt }: LearnerOfFile): string | null =>
  completionMark?.day ?? dayOf(completedAt);

function statusOf({ removedAt, status, completedAt, attempt }: LearnerOfFile): string {
  if (removedAt !== null) {
    return 'Removed';
  }
  if (status === 'deactivated') {
    return 'Deactivated';
  }
  if (completedAt !== null) {
    return 'Finished';
  }
  return attempt === null ? 'Not started' : 'In progress';
}

function amountOf({ scaled, raw }: ReportedScore): string | null {
  if (scaled !== null) {
    return `${scorePercent(scaled)}%`;
  }
  // Nobody knows out of how many.
  return raw === null ? null : `${Number(raw.toFixed(DECIMALS))} ${raw === 1 ? 'point' : 'points'}`;
}

/** "85%, passed", or "Fire drill: 40% so far" in a course made of lessons. */
function scoreOf(score: ReportedScore): string {
  const { item, verdict, final } = score;
  const said = [amountOf(score), verdict].filter(Boolean).join(', ');
  return `${item === null ? '' : `${item.title}: `}${said}${final ? '' : ' so far'}`;
}

type Column<T> = readonly [name: string, cell: (learner: T) => string | null];

const WHO: Column<LearnerOfFile>[] = [
  ['Name', ({ displayName, email }) => displayName ?? email ?? NO_NAME],
  ['Team', ({ teams }) => teams.join('; ')],
];
const COURSE: Column<LearnerOfAllFile> = ['Course', ({ course }) => course.title];
const HOW_FAR: Column<LearnerOfFile>[] = [
  ['Status', statusOf],
  ['Enrolled (UTC)', ({ enrolledAt }) => dayOf(enrolledAt)],
  ['Due (UTC)', ({ dueAt }) => dayOf(dueAt)],
  ['Late', ({ overdue }) => (overdue ? 'Yes' : 'No')],
  ['Finished (UTC)', finishedOn],
  ['Score', ({ scores }) => scores.map(scoreOf).join('; ')],
  // Scripts of others read these files by the place of a column: a new one goes at the end.
  ['Completed by hand', ({ completionMark }) => (completionMark ? 'Yes' : 'No')],
];

const fileOf = <T>(columns: readonly Column<T>[], learners: readonly T[]): string =>
  toCsv(
    columns.map(([name]) => name),
    learners.map((learner) => columns.map(([, cell]) => cell(learner))),
  );

/** The learners of a course as a CSV file, in the order of the list. */
export const learnersCsv = (learners: readonly LearnerOfFile[]): string =>
  fileOf([...WHO, ...HOW_FAR], learners);

/** The learners of every course, a line for each person and course. */
export const allLearnersCsv = (learners: readonly LearnerOfAllFile[]): string =>
  fileOf([...WHO, COURSE, ...HOW_FAR], learners);
