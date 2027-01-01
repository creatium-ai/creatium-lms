import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { type PeerReviewJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess, stillOpen } from '../access.js';
import { isOpen } from '../items/opening.js';
import { isShown } from '../items/shown.js';
import { holdAttempt } from '../items/total.js';
import { type AttemptOwner, type AttemptRefusal } from '../progress.js';
import { rowsOf } from '../raw.js';

/** Why a learner can neither read nor change what they handed in for an assignment. */
export type StandingRefusal =
  Exclude<AttemptRefusal, 'superseded' | 'changed' | 'wrong_rule'> | 'not_assignment';

export interface Standing {
  enrolmentId: string;
  courseId: string;
  itemId: string;
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
  /** It is open to them by now. */
  due: boolean;
  done: boolean;
  /** A renewal set it aside: to read, and not to add to. */
  past: boolean;
  ways: string | null;
  /** Null where a trainer reviews. */
  peerReview: PeerReviewJson | null;
}

/** The caller's own attempt at an item. Anyone else's is as if it did not exist. */
export async function standingOf(db: Database, owner: AttemptOwner): Promise<Standing | undefined> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select e.id::text as "enrolmentId", e.course_id::text as "courseId", i.id::text as "itemId",
               e.removed_at is not null as "removed",
               c.published and c.deleted_at is null as "published", ${stillOpen()} as "open",
               ${isShown()} as "there", ${isOpen()} as "due",
               a.completed_at is not null as "done", i.hand_in_ways as "ways",
               i.peer_review as "peerReview",
               a.past_item_id is not null as "past"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
        where a.id = ${owner.attemptId} and a.organisation_id = ${owner.organisationId}
          and e.user_id = ${owner.userId}`,
  );
  return found;
}

export function refusalOf(
  found: Standing | undefined,
  writes = false,
): StandingRefusal | undefined {
  if (!found) {
    return 'not_found';
  }
  const order: [boolean, StandingRefusal][] = [
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    // What is finished or set aside stays to read when its author moves the date.
    [!found.due && (writes || !(found.done || found.past)), 'item_not_found'],
    [found.ways === null, 'not_assignment'],
  ];
  return order.find(([refused]) => refused)?.[1];
}

/** Whether the assignment takes this: text, a link, or files beside them. */
export const takes = ({ ways }: Pick<Standing, 'ways'>, way: string): boolean =>
  ways?.split(',').includes(way) ?? false;

/**
 * One change to the caller's own work. The attempt and then the enrolment are held, so a review, a
 * second press and the end of someone's access each come wholly before this or after it.
 */
export async function whileHeld<T>(
  tx: Transaction,
  owner: AttemptOwner,
  change: (found: Standing) => Promise<T>,
): Promise<T | { status: StandingRefusal }> {
  const early = await standingOf(tx, owner);
  if (!early) {
    return { status: 'not_found' };
  }
  await holdAttempt(tx, sql`${owner.attemptId}::uuid`);
  await holdAccess(tx, sql`${early.enrolmentId}::uuid`);
  const found = await standingOf(tx, owner);
  const refused = refusalOf(found, true);
  return found && !refused ? change(found) : { status: refused ?? 'not_found' };
}
