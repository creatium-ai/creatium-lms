import { and, eq } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type BadgePart } from '../audit-badges.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { inSmallLetters, sameId } from '../same-id.js';
import { badgeAwards, badges } from '../schema.js';
import { type Database } from '../sign-in.js';
import { hasGoal, isSameGoal, setGoal } from './goal.js';
import { changingBadges, refused } from './hold.js';
import { findBadge } from './read.js';
import {
  type BadgeChanges,
  type BadgeOutcome,
  type BadgeRefused,
  type BadgeRow,
  type NewBadge,
} from './types.js';

const WORDS = ['name', 'about', 'shape', 'active'] as const;

/** What a save changes of a badge. */
function partsChanged(before: BadgeRow, given: Omit<BadgeChanges, 'revision'>): BadgePart[] {
  const words = WORDS.filter((part) => before[part] !== given[part]);
  return isSameGoal(before.goal, given.goal) ? words : [...words, 'goal'];
}

async function saved(tx: Transaction, organisationId: string, id: string): Promise<BadgeOutcome> {
  const badge = await findBadge(tx, organisationId, id);
  return badge ? { ok: true, badge } : refused('not_found');
}

/** Makes a badge. With the same `key`, asking again answers with the one already made. */
export const createBadge = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { key, limit, ...given }: NewBadge & { key: string; limit: number },
): Promise<BadgeOutcome> =>
  changingBadges(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const id = sameId('badge', organisationId, actor.id, inSmallLetters(key));
    const made = await findBadge(tx, organisationId, id);
    if (made) {
      const isSame =
        made.revision > 0 || partsChanged(made, { ...given, active: true }).length === 0;
      return isSame ? { ok: true, badge: made } : refused('made_otherwise');
    }
    if ((await tx.$count(badges, eq(badges.organisationId, organisationId))) >= limit) {
      return refused('too_many');
    }
    if (!(await hasGoal(tx, organisationId, given.goal))) {
      return refused('no_goal');
    }
    const { name, about, shape, goal } = given;
    await tx.insert(badges).values({ id, organisationId, name, about, shape });
    await setGoal(tx, { organisationId, badgeId: id }, goal);
    await recordAudit(tx, actor, { action: 'badge.created', targetId: id, details: {} });
    return saved(tx, organisationId, id);
  });

/**
 * Changes a badge as its sender saw it, for everybody who has it. Another course or path counts
 * from now on. Asking for what is there already is no change.
 */
export const changeBadge = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, revision, goal, ...words }: BadgeChanges & { id: string },
): Promise<BadgeOutcome> =>
  changingBadges(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const before = await findBadge(tx, organisationId, id);
    if (!before) {
      return refused('not_found');
    }
    if (before.revision !== revision) {
      return refused('changed');
    }
    const changed = partsChanged(before, { ...words, goal });
    if (changed.length === 0) {
      return { ok: true, badge: before };
    }
    if (changed.includes('goal')) {
      if (!(await hasGoal(tx, organisationId, goal))) {
        return refused('no_goal');
      }
      await setGoal(tx, { organisationId, badgeId: id }, goal);
    }
    await tx
      .update(badges)
      .set({ ...words, revision: revision + 1 })
      .where(and(eq(badges.id, id), eq(badges.organisationId, organisationId)));
    await recordAudit(tx, actor, { action: 'badge.changed', targetId: id, details: { changed } });
    return saved(tx, organisationId, id);
  });

/** Deletes a badge as its sender saw it, while nobody ever had it. */
export const deleteBadge = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { id, revision }: { id: string; revision: number },
): Promise<{ ok: true } | BadgeRefused> =>
  changingBadges<{ ok: true }>(db, actor, policy, async (tx) => {
    const { organisationId } = actor;
    const mine = and(eq(badges.id, id), eq(badges.organisationId, organisationId));
    // A course that is finished right now waits, or is seen here.
    const [held] = await tx
      .select({ name: badges.name, revision: badges.revision })
      .from(badges)
      .where(mine)
      .for('update');
    if (!held) {
      return refused('not_found');
    }
    if ((await tx.$count(badgeAwards, eq(badgeAwards.badgeId, id))) > 0) {
      return refused('given');
    }
    if (held.revision !== revision) {
      return refused('changed');
    }
    await tx.delete(badges).where(mine);
    const details = { name: held.name };
    await recordAudit(tx, actor, { action: 'badge.deleted', targetId: id, details });
    return { ok: true };
  });
