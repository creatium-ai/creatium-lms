import { sql, type SQL } from 'drizzle-orm';
import { enrolments } from '../schema.js';
import { type AttemptState } from './attempt-state.js';
import { toDue, type CourseDue, type DueJson } from './due.js';
import { type EnrolmentRow } from './enrolments.js';
import { toMark, type CompletionMark } from './mark-read.js';
import { timeText } from './raw.js';
import { attemptStateOf } from './state-of-attempt.js';

/** The last enrolment of a page. `at` is its enrolment time as text, to the microsecond. */
export interface EnrolmentKey {
  at: string;
  id: string;
}

export const enrolledAtText = timeText(sql`${enrolments.createdAt}`);

export const beyond = (after: EnrolmentKey | undefined, direction: '<' | '>'): SQL | undefined =>
  after
    ? sql`(${enrolments.createdAt}, ${enrolments.id}) ${sql.raw(direction)} (${after.at}::timestamptz, ${after.id}::uuid)`
    : undefined;

/** The last course of a page of the person's own: the late ones come before the others. */
export interface MyCoursesKey extends EnrolmentKey {
  late: boolean;
  /** The first page's database clock, for ordering only. Older cursors carry no clock. */
  asOf?: string;
}

export const beyondMine = (after: MyCoursesKey | undefined, late: SQL): SQL | undefined =>
  after
    ? sql`(${late}, ${enrolments.createdAt}, ${enrolments.id}) < (${after.late}::boolean, ${after.at}::timestamptz, ${after.id}::uuid)`
    : undefined;

/** How far one enrolment is. A removed one keeps what it had recorded. */
export interface EnrolmentProgress extends CourseDue {
  enrolmentId: string;
  enrolledAt: Date;
  removedAt: Date | null;
  completedAt: Date | null;
  /** When access ends. Null for no end, and for a removed enrolment. */
  endsAt: Date | null;
  /** Left out unless somebody marked it as completed by hand. */
  completionMark?: CompletionMark;
  /** Taking the course again to renew the certificate. `completedAt` is still the first time. */
  renewing?: true;
  attempt: AttemptState | null;
}

interface EnrolmentWithAttempt {
  enrolment: EnrolmentRow;
  attempt: Parameters<typeof attemptStateOf>[0];
  unopened: boolean;
  due: DueJson;
  markedByName: string | null;
  renewing: boolean;
  /** Of every round, where `attempt` is the newest. */
  timeSpentSeconds: number;
}

function stateFor(
  attempt: EnrolmentWithAttempt['attempt'],
  unopened: boolean,
): AttemptState | null {
  const state = attemptStateOf(attempt);
  return state && unopened ? { ...state, unopened } : state;
}
const withTime = (attempt: AttemptState | null, timeSpentSeconds: number): AttemptState | null =>
  attempt && { ...attempt, timeSpentSeconds };

export const progressOf = ({
  enrolment,
  attempt,
  unopened,
  due,
  markedByName,
  renewing,
  timeSpentSeconds,
}: EnrolmentWithAttempt): EnrolmentProgress => ({
  enrolmentId: enrolment.id,
  enrolledAt: enrolment.createdAt,
  removedAt: enrolment.removedAt,
  completedAt: enrolment.completedAt,
  endsAt: enrolment.removedAt ? null : enrolment.endsAt,
  ...toMark(enrolment, markedByName),
  ...(renewing && !enrolment.removedAt ? { renewing } : {}),
  attempt: withTime(stateFor(attempt, unopened), timeSpentSeconds),
  ...toDue(due),
});
