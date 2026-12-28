import { and, eq, sql } from 'drizzle-orm';
import { waitingCourseChanges } from '../../schema.js';

/** How many days a change is kept, from when it was asked for or decided on. */
export const WAITING_CHANGE_DAYS = 30;

export type WaitingChangeRow = typeof waitingCourseChanges.$inferSelect;
export type WaitingState = WaitingChangeRow['state'];

export interface WaitingChangeKey {
  organisationId: string;
  courseId: string;
  id: string;
}

const since = sql`coalesce(${waitingCourseChanges.decidedAt}, ${waitingCourseChanges.askedAt})`;
const days = sql`now() - make_interval(days => ${WAITING_CHANGE_DAYS})`;

/** The clean-up comes once a day. A change is gone for everybody as soon as its time is over. */
export const isKept = sql`${since} >= ${days}`;
export const isOver = sql`${since} < ${days}`;

export const isWaiting = eq(waitingCourseChanges.state, 'waiting');

export const thisChange = ({ organisationId, courseId, id }: WaitingChangeKey) =>
  and(
    eq(waitingCourseChanges.id, id),
    eq(waitingCourseChanges.courseId, courseId),
    eq(waitingCourseChanges.organisationId, organisationId),
  );
