import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { handIns } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess } from '../access.js';
import { type AttemptState, changeAttempt, RETURNING_ATTEMPT } from '../attempt-state.js';
import { holdAttempt } from '../items/total.js';
import {
  type PeerStanding,
  peerStandingOf,
  type Received,
  receivedOf,
} from '../peer-reviews/mine.js';
import { type AttemptOwner } from '../progress.js';
import {
  canHandIn,
  type HandInRow,
  type MyVersion,
  versionsInAllRounds,
  versionsOf,
  type Work,
} from './rows.js';
import { type ClosedAssignment, refusalOf, type Standing, standingOf } from './standing.js';

/**
 * `handed_in`: something waits, was accepted, or is asked for in another way by now, or the learner
 * began the course again.
 */
type HandInRefusal = ClosedAssignment | 'handed_in';

/** What the learner handed in, in every round, and whether they can hand in now. */
export interface Mine {
  versions: MyVersion[];
  canHandIn: boolean;
  /** What other learners said of them. Left out without any. */
  received?: Received[];
  /** Where they are with the reviews. Left out where a trainer reviews. */
  peer?: PeerStanding;
}

export type MyHandInsResult = ({ status: 'found' } & Mine) | { status: ClosedAssignment };

export type HandInResult =
  ({ status: 'handed_in_now'; attempt: AttemptState | null } & Mine) | { status: HandInRefusal };

export async function mineOf(
  db: Database,
  owner: AttemptOwner,
  { past, itemId, peerReview }: Pick<Standing, 'past' | 'itemId' | 'peerReview'>,
): Promise<Mine> {
  const versions = await versionsInAllRounds(db, owner);
  const newest = versions.find(({ earlierRound }) => !earlierRound);
  const received = await receivedOf(db, versions);
  const task = peerReview && { organisationId: owner.organisationId, itemId, peerReview };
  return {
    versions,
    canHandIn: !past && canHandIn(newest),
    ...(received.length > 0 && { received }),
    ...(task && !past && { peer: await peerStandingOf(db, task, owner.attemptId, versions) }),
  };
}

/** What the caller handed in for one assignment, while the course is open to them. */
export async function myHandIns(db: Database, owner: AttemptOwner): Promise<MyHandInsResult> {
  const found = await standingOf(db, owner);
  const refused = refusalOf(found);
  return !found || refused
    ? { status: refused ?? 'not_found' }
    : { status: 'found', ...(await mineOf(db, owner, found)) };
}

/** What someone hands in. `id` stands for one press: sent again with it, nothing is added. */
export interface NewHandIn extends AttemptOwner, Work {
  id: string;
}

const noteActivity = (tx: Transaction, attemptId: string) =>
  changeAttempt(
    tx,
    sql`update attempts set last_activity_at = greatest(attempts.last_activity_at, now())
        where attempts.id = ${attemptId}
        ${RETURNING_ATTEMPT}`,
  );

async function keep(
  tx: Transaction,
  sent: NewHandIn,
  before: readonly HandInRow[],
  standing: Standing,
): Promise<HandInResult> {
  const { id, organisationId, attemptId, format, body } = sent;
  const number = (before.at(0)?.number ?? 0) + 1;
  const [added] = await tx
    .insert(handIns)
    .values({ id, organisationId, attemptId, number, format, body })
    // The id is in use at another assignment, which is not for this caller to know.
    .onConflictDoNothing()
    .returning();
  if (!added) {
    return { status: 'handed_in' };
  }
  const attempt = (await noteActivity(tx, attemptId)) ?? null;
  return { status: 'handed_in_now', ...(await mineOf(tx, sent, standing)), attempt };
}

async function add(tx: Transaction, sent: NewHandIn, standing: Standing): Promise<HandInResult> {
  const { ways, past } = standing;
  const { id, format, body } = sent;
  const before = await versionsOf(tx, sent);
  const same = before.find((version) => version.id === id.toLowerCase());
  if (same) {
    return same.format === format && same.body === body
      ? { status: 'handed_in_now', ...(await mineOf(tx, sent, standing)), attempt: null }
      : { status: 'handed_in' };
  }
  if (past || !canHandIn(before.at(0)) || !ways?.split(',').includes(format)) {
    return { status: 'handed_in' };
  }
  return keep(tx, sent, before, standing);
}

/**
 * Hands in one version of the caller's work. The attempt and then the enrolment are held, so a
 * review, a second press and the end of someone's access each come wholly before this or after it.
 */
export const handInWork = (db: Database, sent: NewHandIn): Promise<HandInResult> =>
  db.transaction(async (tx) => {
    const early = await standingOf(tx, sent);
    if (!early) {
      return { status: 'not_found' };
    }
    await holdAttempt(tx, sql`${sent.attemptId}::uuid`);
    await holdAccess(tx, sql`${early.enrolmentId}::uuid`);
    const found = await standingOf(tx, sent);
    const refused = refusalOf(found);
    return !found || refused ? { status: refused ?? 'not_found' } : add(tx, sent, found);
  });
