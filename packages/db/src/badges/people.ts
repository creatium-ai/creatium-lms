import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { afterPosition } from '../groups/read.js';
import { type GroupListPosition } from '../groups/types.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { badgeAwards, badges, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changingBadges, refused } from './hold.js';
import { type BadgePeoplePage, type BadgeRefused } from './types.js';

const a = badgeAwards;
// The order of every list of people: by name, or by email for someone without one.
const sortName = sql<string>`lower(coalesce(${users.displayName}, ${users.email}))`;

interface Of {
  organisationId: string;
  badgeId: string;
}

const held = ({ organisationId, badgeId }: Of) =>
  and(eq(a.organisationId, organisationId), eq(a.badgeId, badgeId), isNull(a.takenBackAt));

/** One page of the people who have a badge. */
export async function listBadgePeople(
  db: Database,
  of: Of,
  { limit, after }: { limit: number; after?: GroupListPosition },
): Promise<BadgePeoplePage> {
  const rows = await db
    .select({
      id: users.id,
      name: users.displayName,
      email: users.email,
      givenAt: a.givenAt,
      byHand: sql<boolean>`${a.earnedBy} is null`,
      sortName,
    })
    .from(a)
    .innerJoin(users, and(eq(users.id, a.userId), eq(users.organisationId, of.organisationId)))
    .where(and(held(of), ...afterPosition(sortName, sql`${users.id}`, after)))
    .orderBy(asc(sortName), asc(users.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    people: page.map(({ sortName: _sortName, ...person }) => person),
    next: last && rows.length > limit ? { sortName: last.sortName, id: last.id } : null,
  };
}

export const countBadgePeople = (db: Database, of: Of): Promise<number> => db.$count(a, held(of));

interface Given {
  badgeId: string;
  userId: string;
}

/** Undefined for a person the company does not have. */
async function statusOf(tx: Transaction, organisationId: string, userId: string) {
  const found = await tx
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organisationId, organisationId)));
  return found.at(0)?.status;
}

/** Whether it is on. Undefined for a badge the company does not have. */
async function isActive(
  tx: Transaction,
  organisationId: string,
  badgeId: string,
): Promise<boolean | undefined> {
  const found = await tx
    .select({ active: badges.active })
    .from(badges)
    .where(and(eq(badges.id, badgeId), eq(badges.organisationId, organisationId)));
  return found.at(0)?.active;
}

/** Gives a badge by hand. Somebody who has it keeps the one they have. */
export const giveBadge = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { badgeId, userId }: Given,
): Promise<{ ok: true } | BadgeRefused> =>
  changingBadges<{ ok: true }>(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const active = await isActive(tx, organisationId, badgeId);
    if (!active) {
      return refused(active === undefined ? 'not_found' : 'inactive');
    }
    const status = await statusOf(tx, organisationId, userId);
    if (status === undefined || status === 'deactivated') {
      return refused('no_person');
    }
    const added = await tx
      .insert(a)
      .values({ organisationId, badgeId, userId })
      .onConflictDoNothing()
      .returning({ id: a.id });
    if (added.length > 0) {
      await recordAudit(tx, actor, {
        action: 'badge.given',
        targetId: userId,
        details: { badgeId },
      });
    }
    return { ok: true };
  });

/**
 * Takes a badge back, also from a person who was turned off: from now on it comes only by hand. That
 * it was given stays recorded. A person without it: nothing changes.
 */
export const takeBadgeBack = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { badgeId, userId }: Given,
): Promise<{ ok: true } | BadgeRefused> =>
  changingBadges<{ ok: true }>(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    if ((await isActive(tx, organisationId, badgeId)) === undefined) {
      return refused('not_found');
    }
    if ((await statusOf(tx, organisationId, userId)) === undefined) {
      return refused('no_person');
    }
    const taken = await tx
      .update(a)
      .set({ takenBackAt: new Date(), takenBackByAdmin: true })
      .where(and(held({ organisationId, badgeId }), eq(a.userId, userId)))
      .returning({ id: a.id });
    if (taken.length > 0) {
      await recordAudit(tx, actor, {
        action: 'badge.taken_back',
        targetId: userId,
        details: { badgeId },
      });
    }
    return { ok: true };
  });
