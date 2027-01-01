import { sql } from 'drizzle-orm';
import { type PeerReviewJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { isShown } from '../items/shown.js';
import { type AttemptOwner, type AttemptRefusal } from '../progress.js';
import { rowsOf } from '../raw.js';

/** Why an assignment is closed to the learner who asks. */
export type ClosedAssignment =
  Exclude<AttemptRefusal, 'superseded' | 'changed' | 'wrong_rule'> | 'not_assignment';

export interface Standing {
  enrolmentId: string;
  courseId: string;
  itemId: string;
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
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
               ${isShown()} as "there", i.hand_in_ways as "ways", i.peer_review as "peerReview",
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

export function refusalOf(found: Standing | undefined): ClosedAssignment | undefined {
  if (!found) {
    return 'not_found';
  }
  const order: [boolean, ClosedAssignment][] = [
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    [found.ways === null, 'not_assignment'],
  ];
  return order.find(([refused]) => refused)?.[1];
}
