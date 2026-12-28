import { and, eq, gt, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { organisations, personInvites, roleAssignments, users } from '../schema.js';
import { mayTakeName } from '../first-sign-in.js';
import { type Database } from '../sign-in.js';
import { isLive } from './end.js';
import { QUEUED_MAIL } from './link.js';
import { type AcceptedLink, type InviteSummary, type OpenInvite } from './types.js';

/**
 * The invite a link leads to, while it works: not cancelled, not run out, and the person has not
 * signed in or been deactivated. Why a link does not work is not told apart.
 */
export async function findOpenInvite(
  db: Database,
  tokenHash: string,
  now: Date,
): Promise<OpenInvite | undefined> {
  // Read the link and its roles together, so a grant cannot land between the two reads.
  const rows = await db
    .select({
      invite: {
        inviteId: personInvites.id,
        personId: users.id,
        organisationId: users.organisationId,
        organisationName: organisations.name,
        organisationSlug: organisations.slug,
        email: users.email,
        displayName: users.displayName,
        takesName: sql<boolean>`${mayTakeName}`,
      },
      held: { role: roleAssignments.role, orgUnitId: roleAssignments.orgUnitId },
    })
    .from(personInvites)
    .innerJoin(users, eq(users.id, personInvites.userId))
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .leftJoin(roleAssignments, eq(roleAssignments.userId, users.id))
    .where(
      and(
        eq(personInvites.tokenHash, tokenHash),
        isLive,
        isNull(organisations.closedAt),
        gt(personInvites.expiresAt, now),
        eq(users.status, 'invited'),
        isNull(users.externalId),
      ),
    );
  const invite = rows[0]?.invite;
  return invite && { ...invite, roles: rows.flatMap(({ held }) => held ?? []) };
}

/**
 * The invite a link led to, once the person has come in through it. Only whoever holds the whole
 * link can ask, and only ids are read: nothing here says who the person is.
 */
export async function findAcceptedInvite(
  db: Database,
  tokenHash: string,
): Promise<AcceptedLink | undefined> {
  const [found] = await db
    .select({ inviteId: personInvites.id, personId: personInvites.userId })
    .from(personInvites)
    .where(
      and(
        eq(personInvites.tokenHash, tokenHash),
        isNotNull(personInvites.acceptedAt),
        openOrganisation(personInvites.organisationId),
      ),
    );
  return found;
}

/** The invite each of these people is waiting on, in one read however many they are. */
export async function invitesOf(
  db: Database,
  organisationId: string,
  personIds: string[],
): Promise<Map<string, InviteSummary>> {
  const held = new Map<string, InviteSummary>();
  if (personIds.length === 0) {
    return held;
  }
  const rows = await db
    .select({
      userId: personInvites.userId,
      sentAt: personInvites.lastSentAt,
      expiresAt: personInvites.expiresAt,
      sendCount: personInvites.sendCount,
      mail: personInvites.lastMailOutcome,
      mailBegunAt: personInvites.mailBegunAt,
    })
    .from(personInvites)
    .innerJoin(users, eq(users.id, personInvites.userId))
    .where(
      and(
        eq(personInvites.organisationId, organisationId),
        inArray(personInvites.userId, personIds),
        isLive,
        // Someone who has signed in or was deactivated is not waiting on a link any more.
        eq(users.status, 'invited'),
        isNull(users.externalId),
      ),
    );
  for (const { userId, mailBegunAt, ...summary } of rows) {
    const unstarted = mailBegunAt?.getTime() === QUEUED_MAIL.getTime();
    held.set(userId, {
      ...summary,
      mailBegunAt: unstarted ? null : mailBegunAt,
      queued: unstarted && summary.mail === null,
    });
  }
  return held;
}

export async function organisationOf(
  db: Database,
  organisationId: string,
): Promise<{ name: string; slug: string | null } | undefined> {
  const [found] = await db
    .select({ name: organisations.name, slug: organisations.slug })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  return found;
}
