import { createHash } from 'node:crypto';
import { and, eq, inArray, ne, or } from 'drizzle-orm';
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
): Promise<{ subject: string; madeFor: (email: string) => boolean } | undefined> {
  const [found] = await db
    .select({ subject: googleAccounts.subject, emailHash: googleAccounts.emailHash })
    .from(googleAccounts)
    .where(eq(googleAccounts.googleId, googleId));
  return (
    found && {
      subject: found.subject,
      madeFor: (email) => found.emailHash === digestOf(email),
    }
  );
}

/**
 * Ties the two together, or finds them tied. False when either is tied to another one. A link the
 * account has from an earlier address of its own does not count.
 */
export function linkGoogle(
  db: Database,
  { googleId, subject, email }: GoogleLink,
): Promise<boolean> {
  const emailHash = digestOf(email);
  return db.transaction(async (tx) => {
    await tx
      .delete(googleAccounts)
      .where(and(eq(googleAccounts.subject, subject), ne(googleAccounts.emailHash, emailHash)));
    await tx.insert(googleAccounts).values({ googleId, subject, emailHash }).onConflictDoNothing();
    const found = await findGoogleLink(tx, googleId);
    return found?.subject === subject && found.madeFor(email);
  });
}

/** For a link whose account is gone, or has another address now. */
export async function forgetGoogle(db: Database, googleId: string): Promise<void> {
  await db.delete(googleAccounts).where(eq(googleAccounts.googleId, googleId));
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
  byInvite?: true;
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
