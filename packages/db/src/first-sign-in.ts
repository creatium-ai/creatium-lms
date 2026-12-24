import { and, eq, gt, inArray, isNotNull, isNull, ne, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Transaction } from './audit.js';
import { holdOpenCompany } from './company-access.js';
import { acceptLiveInvite, isLive } from './invites/end.js';
import { personInvites, users } from './schema.js';
import { type Database } from './sign-in.js';

export interface FirstSignIn {
  subject: string;
  /** Pass it only when the identity provider says the email is verified. */
  email: string;
  /** Kept only for a person who has no name yet and is not managed over SCIM. */
  name?: string;
}

// The directory decides the name of the people it manages, even when it sent none.
const mayTakeName = and(
  isNull(users.displayName),
  ne(users.source, 'scim'),
  isNull(users.scimUserName),
  isNull(users.scimName),
);

/** What tying an account to a person writes. */
const tied = (signIn: FirstSignIn) => ({
  externalId: signIn.subject,
  linkedAt: sql`now()`,
  status: 'active' as const,
  displayName:
    signIn.name === undefined
      ? undefined
      : sql`case when ${mayTakeName} then ${signIn.name} else ${users.displayName} end`,
});

/**
 * Ties a first sign-in to the person added earlier with that email. It links only when exactly
 * one person who never signed in and is not deactivated has the email, so an email added twice
 * links nobody. It never gives an account a second organisation: for that the person has to open
 * the invite itself (`acceptInvite`).
 */
async function linkWaitingPerson(db: Transaction, signIn: FirstSignIn) {
  const candidate = alias(users, 'candidate');
  const waiting = and(
    eq(candidate.email, sql`lower(${signIn.email})`),
    isNull(candidate.externalId),
    ne(candidate.status, 'deactivated'),
  );
  const matches = db.select({ id: candidate.id }).from(candidate).where(waiting);
  const matchCount = db
    .select({ n: sql`count(*)` })
    .from(candidate)
    .where(waiting);
  const mine = alias(users, 'mine');
  const already = db.select({ id: mine.id }).from(mine).where(eq(mine.externalId, signIn.subject));
  const linked = await db
    .update(users)
    .set(tied(signIn))
    .where(
      and(
        inArray(users.id, matches),
        // Asked again of the row itself: when two requests link at once, or an admin corrects
        // the email meanwhile, this one waits, and Postgres re-checks only these before writing.
        isNull(users.externalId),
        ne(users.status, 'deactivated'),
        eq(users.email, sql`lower(${signIn.email})`),
        sql`(${matchCount}) = 1`,
        notExists(already),
      ),
    )
    .returning({ id: users.id, organisationId: users.organisationId });
  if (linked.length !== 1) {
    return undefined;
  }
  // The link is still inside the transaction. Refusing it rolls back the update too.
  await holdOpenCompany(db, linked[0].organisationId, 'share');
  return linked[0].id;
}

export interface FirstSignInLinked {
  linked: boolean;
  /** The invite the person came in on, when they were still waiting on one that opened. */
  accepted?: { inviteId: string; personId: string };
}

/** Links a first sign-in, and marks the person's invite as accepted in the same transaction. */
export async function linkFirstSignIn(
  db: Database,
  signIn: FirstSignIn,
): Promise<FirstSignInLinked> {
  return db.transaction(async (tx) => {
    const personId = await linkWaitingPerson(tx, signIn);
    if (personId === undefined) {
      return { linked: false };
    }
    const inviteId = await acceptLiveInvite(tx, personId);
    return inviteId === undefined
      ? { linked: true }
      : { linked: true, accepted: { inviteId, personId } };
  });
}

export type AcceptedInvite = NonNullable<FirstSignInLinked['accepted']>;

/**
 * Whether the first sign-in was tied to a person. `onAccepted` hears of the invite they came in
 * on, once it is written. See `linkFirstSignIn`.
 */
export async function linkPersonToSubject(
  db: Database,
  signIn: FirstSignIn,
  onAccepted?: (accepted: AcceptedInvite) => void,
): Promise<boolean> {
  const { linked, accepted } = await linkFirstSignIn(db, signIn);
  if (accepted) {
    onAccepted?.(accepted);
  }
  return linked;
}

export interface InviteTaken {
  organisationId: string;
  /** Missing when the account came in by this link before. */
  accepted?: AcceptedInvite;
}

interface Invited {
  userId: string;
  organisationId: string;
}

// The person came in by this link before: opening it again only leads back there.
async function acceptedBefore(tx: Transaction, subject: string, tokenHash: string) {
  const [found] = await tx
    .select({ organisationId: users.organisationId })
    .from(personInvites)
    .innerJoin(users, eq(users.id, personInvites.userId))
    .where(
      and(
        eq(personInvites.tokenHash, tokenHash),
        isNotNull(personInvites.acceptedAt),
        eq(users.externalId, subject),
      ),
    );
  return found;
}

/** The one person the invite was made for, unless the account is somebody there already. */
async function tieInvited(tx: Transaction, signIn: FirstSignIn, invite: Invited) {
  const mine = alias(users, 'mine');
  const there = and(
    eq(mine.externalId, signIn.subject),
    eq(mine.organisationId, invite.organisationId),
  );
  const [linked] = await tx
    .update(users)
    .set(tied(signIn))
    .where(
      and(
        eq(users.id, invite.userId),
        isNull(users.externalId),
        eq(users.status, 'invited'),
        eq(users.email, sql`lower(${signIn.email})`),
        notExists(tx.select({ id: mine.id }).from(mine).where(there)),
      ),
    )
    .returning({ id: users.id });
  return linked?.id;
}

/** The link was replaced while the person was being tied. Thrown, so that the tie is undone. */
class InviteGone extends Error {}

/**
 * Ties the account to the one person an invite was made for, also when it is somebody in another
 * organisation already. It takes both the link and a verified email equal to the invited one, so
 * neither a link passed on nor an address alone gets anyone in. Undefined: nothing was tied, and
 * why is not told apart.
 */
export async function acceptInvite(
  db: Database,
  signIn: FirstSignIn,
  tokenHash: string,
): Promise<InviteTaken | undefined> {
  const take = async (tx: Transaction): Promise<InviteTaken | undefined> => {
    const [invite] = await tx
      .select({ userId: personInvites.userId, organisationId: personInvites.organisationId })
      .from(personInvites)
      .where(
        and(
          eq(personInvites.tokenHash, tokenHash),
          isLive,
          gt(personInvites.expiresAt, sql`now()`),
        ),
      );
    if (!invite) {
      return acceptedBefore(tx, signIn.subject, tokenHash);
    }
    await holdOpenCompany(tx, invite.organisationId, 'share');
    const personId = await tieInvited(tx, signIn, invite);
    if (personId === undefined) {
      return undefined;
    }
    const inviteId = await acceptLiveInvite(tx, personId, tokenHash);
    if (inviteId === undefined) {
      throw new InviteGone();
    }
    return { organisationId: invite.organisationId, accepted: { inviteId, personId } };
  };
  return db.transaction(take).catch((error: unknown) => {
    if (error instanceof InviteGone) {
      return undefined;
    }
    throw error;
  });
}
