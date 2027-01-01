import { sql } from 'drizzle-orm';
import { type PeerAnswerJson } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type HandInRow, type MyVersion, type Work } from '../hand-ins/rows.js';
import { rowsOf } from '../raw.js';
import { pickWork } from './pick.js';
import { type PeerTask, STANDS, takingOf } from './taking.js';

export interface PeerStanding {
  next: 'hand_in' | 'review' | 'take' | 'no_work' | 'reviews' | 'trainer' | 'done';
  asked: number;
  given: number;
  got: number;
  canGiveMore: boolean;
  /** Never whose it is. */
  toReview: ({ id: string } & Work) | null;
}

export interface Received {
  id: string;
  handInId: string;
  answers: PeerAnswerJson[];
}

/** What other learners said of these versions, without a word of who. */
export async function receivedOf(
  db: Database,
  versions: readonly Pick<HandInRow, 'id'>[],
): Promise<Received[]> {
  if (versions.length === 0) {
    return [];
  }
  const ids = sql.join(
    versions.map(({ id }) => sql`${id}::uuid`),
    sql`, `,
  );
  return rowsOf<Received>(
    db,
    sql`select p.id::text as "id", p.hand_in_id::text as "handInId", p.answers as "answers"
        from peer_reviews p
        where p.hand_in_id in (${ids}) and p.sent_at is not null and ${STANDS}
        order by p.sent_at, p.id`,
  );
}

/** The work they were given and have not reviewed. That of someone who left went with them. */
async function workOf(db: Database, attemptId: string): Promise<PeerStanding['toReview']> {
  const [work] = await rowsOf<{ id: string } & Work>(
    db,
    sql`select p.id::text as "id", h.format as "format", h.body as "body"
        from peer_reviews p
        join hand_ins h on h.id = p.hand_in_id
        join attempts a on a.id = h.attempt_id
        join enrolments e on e.id = a.enrolment_id
        join users u on u.id = e.user_id
        where p.reviewer_attempt_id = ${attemptId} and p.sent_at is null and ${STANDS}
          and e.removed_at is null and u.status <> 'deactivated'
        order by p.given_at, p.id limit 1`,
  );
  return work ?? null;
}

interface Facts {
  hasHandedIn: boolean;
  hasWork: boolean;
  isComplete: boolean;
  isDecided: boolean;
  owes: boolean;
  canTake: boolean;
}

function nextOf(facts: Facts): PeerStanding['next'] {
  const { hasHandedIn, hasWork, isComplete, isDecided, owes, canTake } = facts;
  const steps: [boolean, PeerStanding['next']][] = [
    [!hasHandedIn, 'hand_in'],
    [hasWork, 'review'],
    [isComplete, 'done'],
    [isDecided, 'trainer'],
    [owes && canTake, 'take'],
    [owes, 'no_work'],
  ];
  return steps.find(([is]) => is)?.[1] ?? 'reviews';
}

/**
 * Where someone is with the reviews of an assignment: what they gave and got in this round of the
 * course, and what they do next. `versions` is what they handed in, the newest first.
 */
export async function peerStandingOf(
  db: Database,
  task: PeerTask,
  attemptId: string,
  versions: readonly MyVersion[],
): Promise<PeerStanding> {
  const now = versions.filter(({ earlierRound }) => !earlierRound);
  const first = now.at(-1);
  const taking = await takingOf(db, task);
  const sent = ({ counts, isSent }: (typeof taking.given)[number]) => counts && isSent;
  const given = taking.given.filter((one) => sent(one) && one.reviewerAttemptId === attemptId);
  const got = first ? await receivedOf(db, [first]) : [];
  const toReview = await workOf(db, attemptId);
  const asked = task.peerReview.reviews;
  const isComplete = taking.people.some((one) => one.attemptId === attemptId && !one.isOpen);
  const owes = !isComplete && given.length < asked;
  const hasWork = toReview !== null;
  const canTake = first !== undefined && pickWork(taking, attemptId) !== undefined;
  const isDecided = first !== undefined && first.decision !== null;
  const facts = { hasHandedIn: first !== undefined, hasWork, isComplete, isDecided, owes, canTake };
  return {
    next: nextOf(facts),
    asked,
    given: given.length,
    got: got.length,
    canGiveMore: canTake && !owes && !hasWork,
    toReview,
  };
}
