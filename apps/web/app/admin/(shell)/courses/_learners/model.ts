import type { CompletionMark, DueDate, LearnerProgress } from '@open-lms/contracts';
import { percentSoFar, shareSoFar } from '../../../_ui/percent';
import { readableTime } from '../_course/facts';
import { briefDate, readableDate } from '../_course/model';
import { earlierDue } from '../_due/due-copy';
import { dueAtOf } from '../_due/model';
import { toScores, type Score } from '../_scores/score-words';

export type LearnerStatus = 'completed' | 'in_progress' | 'not_started';

/** What the report shows for one enrolment. */
export interface LearnerRow {
  /** The enrolment, which stays the same when a person is removed and enrolled again. */
  key: string;
  userId: string;
  removalReview?: string;
  name: string;
  status: LearnerStatus;
  /** 0 to 1, for a bar. */
  share: number;
  /** "Completed", "Completed by hand", "34% done", "Started" or "Not started". */
  progress: string;
  /** Null while nothing measured any: a link never does. */
  watched: string | null;
  /** An instant, so the browser can show the reader's calendar day, or the day of a mark. */
  completedAt: string | null;
  /** Somebody marked it as completed by hand. Null when the person completed it themselves. */
  mark: CompletionMark | null;
  /** They completed it, and take it again now for a new certificate. */
  renewing?: boolean | undefined;
  lastActiveAt: string | null;
  enrolledAt: string;
  /** "12 Jan 2027". Null without a due date. */
  due: string | null;
  /** The same without the year when it is this one, for the list. */
  dueInList: string | null;
  overdue: boolean;
  /** Empty while nothing was reported. */
  scores: Score[];
  /** Left out where the due date is not this person's own: a rule or a learning path has it. */
  own?: { due: DueDate; note?: string };
  /**
   * When their access ends, `at` null without an end. Left out for a removed person, and from a
   * server that has no end of access yet.
   */
  end?: { at: string | null; ended: boolean };
  removed: boolean;
}

const NO_NAME = 'Name not given';

/** An invited person has no name yet, so their email tells them apart. */
export const shownName = ({
  displayName,
  email,
}: Pick<LearnerProgress, 'displayName' | 'email'>): string => displayName ?? email ?? NO_NAME;

function statusOf({ completedAt, attempt }: LearnerProgress): LearnerStatus {
  if (completedAt !== null) {
    return 'completed';
  }
  return attempt === null ? 'not_started' : 'in_progress';
}

function progressOf({ completedAt, completionMark, attempt }: LearnerProgress): string {
  if (completedAt !== null) {
    return completionMark ? 'Completed by hand' : 'Completed';
  }
  if (attempt === null) {
    return 'Not started';
  }
  // A link tells nothing between being opened and being completed.
  const percent = percentSoFar(attempt.progress);
  return percent === 0 ? 'Started' : `${percent}% done`;
}

function ownOf({ byHand, removedAt, dueAt, ownDueAt }: LearnerProgress): LearnerRow['own'] {
  if (!byHand || removedAt !== null) {
    return undefined;
  }
  const note = dueAt === null || dueAt === ownDueAt ? undefined : earlierDue(dueAt);
  return { due: dueAtOf(ownDueAt), note };
}

function endOf({ removedAt, endsAt }: LearnerProgress): LearnerRow['end'] {
  if (removedAt !== null || endsAt === undefined) {
    return undefined;
  }
  return { at: endsAt, ended: endsAt !== null && Date.parse(endsAt) <= Date.now() };
}

// Someone who completed it before attempts were recorded has no attempt to read a date from. The
// day of a mark, of the course or of a lesson, is not one on which they did something here.
const lastActiveOf = ({ attempt, completedAt, completionMark }: LearnerProgress): string | null =>
  attempt?.unopened ? null : (attempt?.lastActivityAt ?? (completionMark ? null : completedAt));

const dueWords = (at: string | null): Pick<LearnerRow, 'due' | 'dueInList'> =>
  at === null
    ? { due: null, dueInList: null }
    : { due: readableDate(at), dueInList: briefDate(at) };

export function toRow(learner: LearnerProgress): LearnerRow {
  const { attempt, completionMark: mark = null } = learner;
  const watched = attempt?.timeSpentSeconds ?? 0;
  return {
    key: learner.enrolmentId,
    userId: learner.userId,
    removalReview: learner.removalReview,
    name: shownName(learner),
    status: statusOf(learner),
    share: learner.completedAt === null ? shareSoFar(attempt?.progress ?? 0) : 1,
    progress: progressOf(learner),
    watched: watched >= 1 ? readableTime(watched) : null,
    completedAt: mark?.day ?? learner.completedAt,
    mark,
    renewing: learner.renewing,
    lastActiveAt: lastActiveOf(learner),
    enrolledAt: learner.enrolledAt,
    ...dueWords(learner.dueAt),
    overdue: learner.overdue,
    scores: toScores(learner.scores),
    own: ownOf(learner),
    end: endOf(learner),
    removed: learner.removedAt !== null,
  };
}
