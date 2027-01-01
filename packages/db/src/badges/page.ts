import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { badgeAwards, badgePictures, badges, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type BadgePageRow } from './types.js';

const a = badgeAwards;
/** Null for a name that is empty, or that is an email address. */
const realName = sql<string | null>`public.course_certificate_name(${users.displayName})`;

type Self = AuditActor & { id: string };

/** What the owner has of this badge, held until the end of the change. Nobody else's is found. */
async function holdOwn(tx: Transaction, { id, organisationId }: Self, awardId: string) {
  const [own] = await tx
    .select({ badgeId: a.badgeId, pageKey: a.pageKey, name: realName })
    .from(a)
    .innerJoin(users, and(eq(users.id, a.userId), eq(users.organisationId, organisationId)))
    .where(
      and(
        eq(a.id, awardId),
        eq(a.userId, id),
        eq(a.organisationId, organisationId),
        isNull(a.takenBackAt),
      ),
    )
    .for('no key update', { of: a });
  return own;
}

const saveKey = (tx: Transaction, { organisationId }: Self, awardId: string, key: string | null) =>
  tx
    .update(a)
    .set({ pageKey: key })
    .where(and(eq(a.id, awardId), eq(a.organisationId, organisationId)));

/**
 * Gives a badge its public page, under a key that nobody can guess. One that has a page keeps it.
 * `no_name`: the page says who has the badge, and there is no name to say.
 */
export const openBadgePage = (
  db: Database,
  actor: Self,
  { awardId, key }: { awardId: string; key: string },
): Promise<{ pageKey: string } | 'not_found' | 'no_name'> =>
  db.transaction(async (tx) => {
    const own = await holdOwn(tx, actor, awardId);
    if (!own) {
      return 'not_found';
    }
    if (own.name === null) {
      return 'no_name';
    }
    if (own.pageKey !== null) {
      return { pageKey: own.pageKey };
    }
    await saveKey(tx, actor, awardId, key);
    await recordAudit(tx, actor, {
      action: 'badge.page_opened',
      targetId: actor.id,
      details: { badgeId: own.badgeId },
    });
    return { pageKey: key };
  });

/** Takes the page away. Its address never works again: the next page has another. */
export const closeBadgePage = (
  db: Database,
  actor: Self,
  awardId: string,
): Promise<'closed' | 'not_found'> =>
  db.transaction(async (tx) => {
    const own = await holdOwn(tx, actor, awardId);
    if (!own) {
      return 'not_found';
    }
    if (own.pageKey !== null) {
      await saveKey(tx, actor, awardId, null);
      await recordAudit(tx, actor, {
        action: 'badge.page_closed',
        targetId: actor.id,
        details: { badgeId: own.badgeId },
      });
    }
    return 'closed';
  });

/**
 * What the page behind a key says, asked anew on every read. Nothing for a badge that was taken
 * back, for someone who can no longer sign in to turn the page off, or for a company that closed.
 */
export async function findBadgePage(db: Database, key: string): Promise<BadgePageRow | undefined> {
  const [row] = await db
    .select({
      organisationId: a.organisationId,
      name: badges.name,
      about: badges.about,
      shape: badges.shape,
      picture: { version: badgePictures.version },
      person: realName,
      givenAt: a.givenAt,
    })
    .from(a)
    .innerJoin(badges, and(eq(badges.id, a.badgeId), eq(badges.organisationId, a.organisationId)))
    .innerJoin(users, and(eq(users.id, a.userId), eq(users.organisationId, a.organisationId)))
    .leftJoin(
      badgePictures,
      and(eq(badgePictures.badgeId, a.badgeId), eq(badgePictures.organisationId, a.organisationId)),
    )
    .where(
      and(
        eq(a.pageKey, key),
        isNull(a.takenBackAt),
        ne(users.status, 'deactivated'),
        openOrganisation(a.organisationId),
      ),
    );
  return row?.person ? { ...row, person: row.person } : undefined;
}
