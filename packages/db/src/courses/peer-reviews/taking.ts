import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { type PeerReviewJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { rowsOf } from '../raw.js';
import { type Given, type Participant, type Taking } from './pick.js';

/** An assignment that learners review, with how they do that. */
export interface PeerTask {
  itemId: string;
  organisationId: string;
  peerReview: PeerReviewJson;
}

/** After this long without an answer the work is given to somebody else too. */
const EXPECTED_FOR = sql`interval '7 days'`;

/** In the course now, for enrolment `e` of person `u`. */
export const IS_IN: SQL = sql`(e.removed_at is null and u.status <> 'deactivated' and ${stillOpen()})`;

/** Whether review `p` is there: no trainer took it away. */
export const STANDS: SQL = sql`p.taken_away_at is null`;

/** Who handed in since they last began the course, and who reviews what. */
export async function takingOf(
  db: Database,
  { itemId, organisationId, peerReview }: PeerTask,
): Promise<Taking> {
  const people = await rowsOf<Participant>(
    db,
    sql`select a.id::text as "attemptId", h.id::text as "handInId",
          h.decision is null as "isUndecided", h.peers_done_at is not null as "isReviewed",
          a.completed_at is null as "isOpen"
        from attempts a
        join hand_ins h on h.attempt_id = a.id and h.number = 1
        join enrolments e on e.id = a.enrolment_id
        join users u on u.id = e.user_id
        where a.item_id = ${itemId} and a.organisation_id = ${organisationId} and ${IS_IN}
        order by h.handed_in_at, h.id`,
  );
  const given = await rowsOf<Given>(
    db,
    sql`select p.hand_in_id::text as "handInId", p.reviewer_attempt_id::text as "reviewerAttemptId",
          p.sent_at is not null as "isSent",
          ${STANDS} and coalesce(p.sent_at is not null or (p.given_at > now() - ${EXPECTED_FOR}
            and theirs.item_id is not null and ${IS_IN}), false) as "counts"
        from peer_reviews p
        join hand_ins h on h.id = p.hand_in_id
        join attempts a on a.id = h.attempt_id
        left join attempts theirs on theirs.id = p.reviewer_attempt_id
        left join enrolments e on e.id = theirs.enrolment_id
        left join users u on u.id = e.user_id
        where a.item_id = ${itemId} and p.organisation_id = ${organisationId}`,
  );
  return { reviews: peerReview.reviews, people, given };
}

/** Held to the end, so that two people who ask at once are given work one after the other. */
export async function holdItem(tx: Transaction, itemId: string): Promise<void> {
  await tx.execute(sql`select 1 from course_items where id = ${itemId} for no key update`);
}
