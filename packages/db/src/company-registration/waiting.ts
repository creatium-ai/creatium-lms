import { and, asc, count, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { changeByHand } from '../change-by-hand.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { companyJoinRequests as requests } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type WaitingToJoin } from './types.js';

const waitingIn = (organisationId: string) =>
  and(
    eq(requests.organisationId, organisationId),
    isNotNull(requests.confirmedAt),
    gt(requests.expiresAt, sql`now()`),
  );

const SHOWN = {
  id: requests.id,
  email: requests.email,
  askedAt: sql<Date>`${requests.confirmedAt}`.mapWith(requests.confirmedAt),
};

/** Who waits for a yes, the longest first, and how many there are in all. */
export async function listWaiting(
  db: Database,
  organisationId: string,
  limit: number,
): Promise<{ items: WaitingToJoin[]; total: number }> {
  const [items, [{ total }]] = await Promise.all([
    db
      .select(SHOWN)
      .from(requests)
      .where(waitingIn(organisationId))
      .orderBy(asc(requests.confirmedAt), asc(requests.id))
      .limit(limit),
    db.select({ total: count() }).from(requests).where(waitingIn(organisationId)),
  ]);
  return { items, total };
}

export async function findWaiting(
  db: Database,
  organisationId: string,
  id: string,
): Promise<WaitingToJoin | undefined> {
  const [found] = await db
    .select(SHOWN)
    .from(requests)
    .where(and(waitingIn(organisationId), eq(requests.id, id)));
  return found;
}

/** The invite took its place, and has its own record. */
export async function endJoinRequest(db: Database, organisationId: string, id: string) {
  await db.delete(requests).where(and(waitingIn(organisationId), eq(requests.id, id)));
}

/** They are not told. Asking again is possible as long as joining is on. */
export function declineJoinRequest(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'declined' | 'not_allowed' | 'not_found'> {
  return changeByHand(db, async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const gone = await tx
      .delete(requests)
      .where(and(waitingIn(actor.organisationId), eq(requests.id, id)))
      .returning({ id: requests.id });
    if (gone.length === 0) {
      return 'not_found';
    }
    await recordAudit(tx, actor, {
      action: 'organisation.registration_declined',
      targetId: actor.organisationId,
      details: {},
    });
    return 'declined';
  });
}
