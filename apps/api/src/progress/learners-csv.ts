import {
  DEFAULT_LEARNER_FIELDS,
  LEARNER_FIELD_LABELS,
  REPORT_FIELD_LABELS,
  scorePercent,
  type LearnerFileField,
  type LearnerProgress,
  type ReportField,
  type ReportedScore,
} from '@open-lms/contracts';
import { toCsv } from '../http/csv.js';

export const NO_NAME = 'Name not given';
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

type SaidScore = Omit<ReportedScore, 'item'>;

function amountOf({ scaled, raw }: SaidScore): string | null {
  if (scaled !== null) {
    return `${scorePercent(scaled)}%`;
  }
  // Nobody knows out of how many.
  return raw === null ? null : `${Number(raw.toFixed(DECIMALS))} ${raw === 1 ? 'point' : 'points'}`;
}

/** "85%, passed", "85%, corrected" or "40% so far". */
export function scoreWords(score: SaidScore): string {
  const said = [amountOf(score), score.corrected ? 'corrected' : score.verdict]
    .filter(Boolean)
    .join(', ');
  return `${said}${score.final ? '' : ' so far'}`;
}

/** The same, or "Fire drill: 40% so far" in a course made of lessons. */
const scoreOf = (score: ReportedScore): string =>
  `${score.item === null ? '' : `${score.item.title}: `}${scoreWords(score)}`;

type Column<T> = readonly [name: string, cell: (learner: T) => string | null];

const CELLS: Record<LearnerFileField, (learner: LearnerOfFile) => string | null> = {
  name: ({ displayName, email }) => displayName ?? email ?? NO_NAME,
  team: ({ teams }) => teams.join('; '),
  status: statusOf,
  enrolledAt: ({ enrolledAt }) => dayOf(enrolledAt),
  dueAt: ({ dueAt }) => dayOf(dueAt),
  overdue: ({ overdue }) => (overdue ? 'Yes' : 'No'),
  completedAt: finishedOn,
  score: ({ scores }) => scores.map(scoreOf).join('; '),
  completedByHand: ({ completionMark }) => (completionMark ? 'Yes' : 'No'),
  timeSpentSeconds: ({ attempt }) => attempt?.timeSpentSeconds.toString() ?? null,
  // Only the learner's own completion can stand in for an older, unrecorded attempt.
  lastActivityAt: ({ attempt, completedAt, completionMark }) =>
    attempt?.unopened ? null : (attempt?.lastActivityAt ?? (completionMark ? null : completedAt)),
};
const columnOf = (field: LearnerFileField): Column<LearnerOfFile> => [
  LEARNER_FIELD_LABELS[field],
  CELLS[field],
];
const COURSE: Column<LearnerOfAllFile> = ['Course', ({ course }) => course.title];

const fileOf = <T>(columns: readonly Column<T>[], learners: readonly T[]): string =>
  toCsv(
    columns.map(([name]) => name),
    learners.map((learner) => columns.map(([, cell]) => cell(learner))),
  );

/** The learners of a course as a CSV file, in the order of the list. */
export const learnersCsv = (
  learners: readonly LearnerOfFile[],
  fields: readonly LearnerFileField[] = DEFAULT_LEARNER_FIELDS,
): string => fileOf(fields.map(columnOf), learners);

const REPORT_CELLS: Record<ReportField, (learner: LearnerOfAllFile) => string | null> = {
  ...CELLS,
  course: COURSE[1],
};

/** One line of a saved report. The screen and the file both have these words. */
export const reportCells = (
  learner: LearnerOfAllFile,
  fields: readonly ReportField[],
): (string | null)[] => fields.map((field) => REPORT_CELLS[field](learner));

export const reportCsv = (
  learners: readonly LearnerOfAllFile[],
  fields: readonly ReportField[],
): string =>
  toCsv(
    fields.map((field) => REPORT_FIELD_LABELS[field]),
    learners.map((learner) => reportCells(learner, fields)),
  );

/** The learners of every course, a line for each person and course. */
export const allLearnersCsv = (learners: readonly LearnerOfAllFile[]): string => {
  const [name, team, ...progress] = DEFAULT_LEARNER_FIELDS.map(columnOf);
  return fileOf([name, team, COURSE, ...progress], learners);
};
