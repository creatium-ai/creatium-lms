import { createHash } from 'node:crypto';
import { and, eq, inArray, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from './audit.js';
import { queueSignInChange, type SignInActor } from './people/sign-in-letter.js';
import { openOrganisation } from './company-access.js';
import { googleAccounts, signInServices, users, vouchedAccounts } from './schema.js';
import { type Database } from './sign-in.js';

const digestOf = (email: string): string =>
  createHash('sha256').update(email.toLowerCase()).digest('hex');

export interface GoogleLink {
  googleId: string;
  /** The id of the account on the sign-in server. */
  subject: string;
  /** The account's own address, which need not be the one Google has now. */
  email: string;
}

/** The account a Google account opens, and whether it still has the address it was tied with. */
export async function findGoogleLink(
  db: Database,
  googleId: string,
): Promise<{ subject: string; since: Date; madeFor: (email: string) => boolean } | undefined> {
  const [found] = await db
    .select({
      subject: googleAccounts.subject,
      emailHash: googleAccounts.emailHash,
      since: googleAccounts.createdAt,
    })
    .from(googleAccounts)
    .where(eq(googleAccounts.googleId, googleId));
  return (
    found && {
      subject: found.subject,
      since: found.since,
      madeFor: (email) => found.emailHash === digestOf(email),
    }
  );
}

interface NewLink extends GoogleLink {
  /** The person an invite was made for. Their account is tied to them a moment later. */
  personId?: string;
  /** When the account got its password, in milliseconds. A link from before that is over. */
  passwordSince?: number;
}

const isHere = and(ne(users.status, 'deactivated'), openOrganisation(users.organisationId));
const place = { id: users.id, organisationId: users.organisationId };

/**
 * Whom a record of the link is about: the account in each of its companies. Before its first
 * sign-in that is the one person it is about to be. With two waiting it is nobody yet.
 */
async function placesOf(tx: Transaction, { subject, email, personId }: NewLink) {
  const mine = await tx
    .select(place)
    .from(users)
    .where(and(eq(users.externalId, subject), isHere));
  if (mine.length > 0) {
    return mine;
  }
  const who =
    personId === undefined ? eq(users.email, email.toLowerCase()) : eq(users.id, personId);
  const waiting = await tx
    .select(place)
    .from(users)
    .where(and(who, isNull(users.externalId), isHere));
  return waiting.length === 1 ? waiting : [];
}

async function recordLink(tx: Transaction, link: NewLink): Promise<void> {
  for (const { id, organisationId } of await placesOf(tx, link)) {
    await recordAudit(
      tx,
      { organisationId, id, requestId: null },
      { action: 'person.google_linked', targetId: id, details: {} },
    );
  }
}

/** Those whose account is nobody here any more. A day is left for an account that is new. */
async function forgetGone(tx: Transaction): Promise<void> {
  await tx
    .delete(googleAccounts)
    .where(
      and(
        lt(googleAccounts.createdAt, sql`now() - interval '1 day'`),
        notExists(
          tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.externalId, googleAccounts.subject)),
        ),
      ),
    );
}

/**
 * Ties the two together, or finds them tied. False when either is tied to another one. A link the
 * account has from an earlier address of its own does not count. A new one is in the activity log.
 */
export function linkGoogle(db: Database, link: NewLink): Promise<boolean> {
  const { googleId, subject, email, passwordSince = 0 } = link;
  const emailHash = digestOf(email);
  return db.transaction(async (tx) => {
    await tx
      .delete(googleAccounts)
      .where(
        and(
          eq(googleAccounts.subject, subject),
          or(
            ne(googleAccounts.emailHash, emailHash),
            lt(googleAccounts.createdAt, new Date(passwordSince)),
          ),
        ),
      );
    const made = await tx
      .insert(googleAccounts)
      .values({ googleId, subject, emailHash })
      .onConflictDoNothing()
      .returning({ googleId: googleAccounts.googleId });
    if (made.length > 0) {
      await recordLink(tx, link);
      await forgetGone(tx);
    }
    const found = await findGoogleLink(tx, googleId);
    return found?.subject === subject && found.madeFor(email);
  });
}

/** For a link whose account is gone, or has another address now. */
export async function forgetGoogle(db: Database, googleId: string): Promise<void> {
  await db.delete(googleAccounts).where(eq(googleAccounts.googleId, googleId));
}

/** Since when a Google account opens this account. Undefined when none does. */
export async function googleSince(db: Database, subject: string): Promise<Date | undefined> {
  const [found] = await db
    .select({ since: googleAccounts.createdAt })
    .from(googleAccounts)
    .where(eq(googleAccounts.subject, subject));
  return found?.since;
}

/** End only the confirmed link. The sign-in response exposes millisecond precision. */
export function endGoogleLink(
  db: Database,
  actor: SignInActor,
  subject: string,
  since?: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const gone = await tx
      .delete(googleAccounts)
      .where(
        and(
          eq(googleAccounts.subject, subject),
          since
            ? sql`date_trunc('milliseconds', ${googleAccounts.createdAt}) = ${since}::timestamptz`
            : undefined,
        ),
      )
      .returning({ subject: googleAccounts.subject });
    if (gone.length === 0) {
      return false;
    }
    await recordAudit(tx, actor, {
      action: 'person.google_unlinked',
      targetId: actor.id,
      details: {},
    });
    await queueSignInChange(tx, actor, 'person.google_unlinked');
    return true;
  });
}

/** Whether any of these companies signs its people in through a service of its own. */
export async function haveOwnSignIn(db: Database, organisationIds: string[]): Promise<boolean> {
  const found = await db
    .select({ alias: signInServices.alias })
    .from(signInServices)
    .where(inArray(signInServices.organisationId, organisationIds))
    .limit(1);
  return found.length > 0;
}

interface Asked {
  subject: string;
  email: string;
  /** They hold the link of an invite, so this sign-in goes to that company and joins no other. */
  byInvite?: boolean;
}

/**
 * Whether a company's own sign-in has a say over this account: it is somebody in such a company, or
 * one signed it in before. An address that was only typed in elsewhere counts for nothing, unless
 * this sign-in would make the account that person, as the first one of an account does.
 */
export async function companySignsIn(
  db: Database,
  { subject, email, byInvite }: Asked,
): Promise<boolean> {
  const found = await db
    .select({ id: users.organisationId, account: users.externalId, status: users.status })
    .from(users)
    .where(or(eq(users.email, email.toLowerCase()), eq(users.externalId, subject)));
  const joinsWaiting = !byInvite && found.every(({ account }) => account !== subject);
  const places = found.filter(({ account, status }) => {
    if (status === 'deactivated') {
      return false;
    }
    return account === null ? joinsWaiting : status === 'active' || account === subject;
  });
  const ids = places.map(({ id }) => id);
  if (ids.length > 0 && (await haveOwnSignIn(db, ids))) {
    return true;
  }
  const kept = await db
    .select({ id: vouchedAccounts.id })
    .from(vouchedAccounts)
    .where(eq(vouchedAccounts.subject, subject))
    .limit(1);
  return kept.length > 0;
}
