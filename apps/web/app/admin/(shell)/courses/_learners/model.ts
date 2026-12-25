import type { DueDate, LearnerProgress } from '@open-lms/contracts';
import { percentSoFar, shareSoFar } from '../../../_ui/percent';
import { readableTime } from '../_course/facts';
import { dueOn, earlierDue } from '../_due/due-copy';
import { dueAtOf } from '../_due/model';

export type LearnerStatus = 'completed' | 'in_progress' | 'not_started';

/** What the report shows for one enrolment. */
export interface LearnerRow {
  /** The enrolment, which stays the same when a person is removed and enrolled again. */
  key: string;
  userId: string;
  name: string;
  status: LearnerStatus;
  /** 0 to 1, for a bar. */
  share: number;
  /** "Completed", "34% done", "Started" or "Not started". */
  progress: string;
  /** This and the next two are moments: the page writes them as days of the reader's own. */
  completedAt: string | null;
  lastActive: string | null;
  enrolled: string;
  watched: string;
  /** "Due 12 Jan 2027". Null without a due date. */
  due: string | null;
  overdue: boolean;
  /** Left out where the due date is not this person's own: a rule or a learning path has it. */
  own?: { due: DueDate; note?: string };
  removed: boolean;
}

const NO_NAME = 'Name not given';
export const NOTHING_YET = 'None';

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

function progressOf({ completedAt, attempt }: LearnerProgress): string {
  if (completedAt !== null) {
    return 'Completed';
  }
  if (attempt === null) {
    return 'Not started';
  }
  // A link tells nothing between being opened and being completed.
  const percent = percentSoFar(attempt.progress);
  return percent === 0 ? 'Started' : `${percent}% done`;
}

// Someone who completed it before attempts were recorded has no attempt to read a date from.
const lastActiveOf = ({ completedAt, attempt }: LearnerProgress): string | null =>
  attempt?.lastActivityAt ?? completedAt;

function ownOf({ byHand, removedAt, dueAt, ownDueAt }: LearnerProgress): LearnerRow['own'] {
  if (!byHand || removedAt !== null) {
    return undefined;
  }
  const note = dueAt === null || dueAt === ownDueAt ? undefined : earlierDue(dueAt);
  return { due: dueAtOf(ownDueAt), note };
}

export function toRow(learner: LearnerProgress): LearnerRow {
  const { attempt } = learner;
  const watched = attempt?.timeSpentSeconds ?? 0;
  return {
    key: learner.enrolmentId,
    userId: learner.userId,
    name: shownName(learner),
    status: statusOf(learner),
    share: learner.completedAt === null ? shareSoFar(attempt?.progress ?? 0) : 1,
    progress: progressOf(learner),
    completedAt: learner.completedAt,
    watched: watched >= 1 ? readableTime(watched) : NOTHING_YET,
    lastActive: lastActiveOf(learner),
    enrolled: learner.enrolledAt,
    due: learner.dueAt === null ? null : dueOn(learner.dueAt),
    overdue: learner.overdue,
    own: ownOf(learner),
    removed: learner.removedAt !== null,
  };
}
