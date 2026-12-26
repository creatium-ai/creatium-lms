import { scorePercent, type LearnerProgress, type ReportedScore } from '@open-lms/contracts';
import { toCsv, type CsvRow } from '../http/csv.js';

const HEADER = [
  'Name',
  'Team',
  'Status',
  'Enrolled (UTC)',
  'Due (UTC)',
  'Late',
  'Finished (UTC)',
  'Score',
];
const NO_NAME = 'Name not given';
const DECIMALS = 2;
const DAY_LENGTH = 'YYYY-MM-DD'.length;

/** One person of the file, with the names of the teams that whoever takes it may see. */
export type LearnerOfFile = LearnerProgress & { teams: readonly string[]; deactivated: boolean };

const dayOf = (at: string | null): string | null => at && at.slice(0, DAY_LENGTH);

/** For a mark by hand the day that was chosen: the time kept with it can be on the day before. */
const finishedOn = ({ completionMark, completedAt }: LearnerOfFile): string | null =>
  completionMark?.day ?? dayOf(completedAt);

function statusOf({ removedAt, deactivated, completedAt, attempt }: LearnerOfFile): string {
  if (removedAt !== null) {
    return 'Removed';
  }
  if (deactivated) {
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

const rowOf = (learner: LearnerOfFile): CsvRow => [
  learner.displayName ?? learner.email ?? NO_NAME,
  learner.teams.join('; '),
  statusOf(learner),
  dayOf(learner.enrolledAt),
  dayOf(learner.dueAt),
  learner.overdue ? 'Yes' : 'No',
  finishedOn(learner),
  learner.scores.map(scoreOf).join('; '),
];

/** The learners of a course as a CSV file, in the order of the list. */
export const learnersCsv = (learners: readonly LearnerOfFile[]): string =>
  toCsv(HEADER, learners.map(rowOf));
