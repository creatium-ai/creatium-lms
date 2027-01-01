import { sql } from 'drizzle-orm';
import { attempts, enrolments } from '../schema.js';

/** Who marked a course as completed by hand, and why. Never for the learner themselves. */
export interface CompletionMark {
  /** Null when that person has no name, or is no longer there. */
  byName: string | null;
  reason: string;
  /** The day they chose, as `YYYY-MM-DD`. */
  day: string;
}

interface Marked {
  completedReason: string | null;
  completedDay: string | null;
}

/** For a read of `enrolments`. */
export const markedByName = sql<string | null>`(select marker.display_name from users marker
  where marker.id = ${enrolments.completedBy})`;

/** Nothing to spread for a course that nobody marked. */
export const toMark = (
  { completedReason: reason, completedDay: day }: Marked,
  byName: string | null,
): { completionMark?: CompletionMark } =>
  reason === null || day === null ? {} : { completionMark: { byName, reason, day } };

/**
 * Whether a course counts as completed only because somebody marked it: `own` is the person's own
 * attempt at the course. The lessons they have not done are then not new ones.
 */
const isOnlyMarked = (
  { completedReason }: Marked,
  own: { completedAt: Date | null } | null,
): boolean => completedReason !== null && !own?.completedAt;

/** What the learner hears of a mark: its day while it stands, and whether it is all there is. */
export interface OwnMark {
  completedDay?: string;
  completedByHand?: true;
}

export const toOwnMark = (enrolment: Marked, own: Parameters<typeof isOnlyMarked>[1]): OwnMark => ({
  ...(enrolment.completedDay === null ? {} : { completedDay: enrolment.completedDay }),
  ...(isOnlyMarked(enrolment, own) ? { completedByHand: true } : {}),
});

/** The same where the attempt is not read along. For a read of `enrolments`. */
export const onlyMarked = sql<boolean>`(${enrolments.completedReason} is not null and not exists (
  select 1 from ${attempts} own where own.enrolment_id = ${enrolments.id}
    and own.item_id is null and own.past_item_id is null and own.completed_at is not null))`;
