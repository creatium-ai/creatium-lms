import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { handIns } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess, stillOpen } from '../access.js';
import { type AttemptState, changeAttempt, RETURNING_ATTEMPT } from '../attempt-state.js';
import { holdAttempt } from '../items/total.js';
import { type AttemptOwner, type AttemptRefusal } from '../progress.js';
import { rowsOf } from '../raw.js';
import { canHandIn, type HandInRow, versionsOf, type Work } from './rows.js';

/** `handed_in`: something waits, was accepted, or is asked for in another way by now. */
type HandInRefusal =
  Exclude<AttemptRefusal, 'superseded' | 'changed' | 'wrong_rule'> | 'not_assignment' | 'handed_in';

export type MyHandInsResult =
  { status: 'found'; versions: HandInRow[] } | { status: Exclude<HandInRefusal, 'handed_in'> };

export type HandInResult =
  | { status: 'handed_in_now'; versions: HandInRow[]; attempt: AttemptState | null }
  | { status: HandInRefusal };

interface Standing {
  enrolmentId: string;
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
  ways: string | null;
}

/** The caller's own attempt at an item. Anyone else's is as if it did not exist. */
async function standingOf(db: Database, owner: AttemptOwner): Promise<Standing | undefined> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select e.id::text as "enrolmentId", e.removed_at is not null as "removed",
               c.published and c.deleted_at is null as "published", ${stillOpen()} as "open",
               i.removed_at is null as "there", i.hand_in_ways as "ways"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join course_items i on i.id = a.item_id
        where a.id = ${owner.attemptId} and a.organisation_id = ${owner.organisationId}
          and e.user_id = ${owner.userId}`,
  );
  return found;
}

function refusalOf(found: Standing | undefined): Exclude<HandInRefusal, 'handed_in'> | undefined {
  if (!found) {
    return 'not_found';
  }
  const order: [boolean, Exclude<HandInRefusal, 'handed_in'>][] = [
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    [found.ways === null, 'not_assignment'],
  ];
  return order.find(([refused]) => refused)?.[1];
}

/** What the caller handed in for one assignment, while the course is open to them. */
export async function myHandIns(db: Database, owner: AttemptOwner): Promise<MyHandInsResult> {
  const refused = refusalOf(await standingOf(db, owner));
  return refused ? { status: refused } : { status: 'found', versions: await versionsOf(db, owner) };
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
  { id, organisationId, attemptId, format, body }: NewHandIn,
  before: readonly HandInRow[],
): Promise<HandInResult> {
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
  return { status: 'handed_in_now', versions: [added, ...before], attempt };
}

async function add(tx: Transaction, sent: NewHandIn, ways: string | null): Promise<HandInResult> {
  const { id, format, body } = sent;
  const before = await versionsOf(tx, sent);
  const same = before.find((version) => version.id === id.toLowerCase());
  if (same) {
    return same.format === format && same.body === body
      ? { status: 'handed_in_now', versions: before, attempt: null }
      : { status: 'handed_in' };
  }
  if (!canHandIn(before.at(0)) || !ways?.split(',').includes(format)) {
    return { status: 'handed_in' };
  }
  return keep(tx, sent, before);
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
    return refused ? { status: refused } : add(tx, sent, found?.ways ?? null);
  });
