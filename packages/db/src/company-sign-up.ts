import { and, count, eq, gt, isNull, lt, lte, ne, or, sql, type SQLWrapper } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { closedCompanyEmail, openOrganisation } from './company-access.js';
import { countWrongCode, forgetOldWrongCodes, guessedTooOften } from './company-sign-up-guesses.js';
import { insertRole } from './people/roles.js';
import { companySignUps as signUps, organisations, users } from './schema.js';
import { type Database } from './sign-in.js';

type Pending = typeof signUps.$inferSelect;
type NewCode = Pick<Pending, 'id' | 'email' | 'name' | 'slug' | 'codeHash'> & {
  lifetimeMs: number;
};

interface Attempt {
  id: string;
  maxTries: number;
}

interface Confirmation extends Attempt {
  maxCompanies?: number;
  role: string;
  /** What to call the person until they choose a name themselves. */
  displayName: (email: string) => string;
}

interface NewAdmin {
  personId: string;
  organisationId: string;
  email: string;
}

interface Account {
  verify: (codeHash: string) => boolean;
  /** Throw on refusal so that the company and this try are rolled back together. */
  provision: (person: NewAdmin) => Promise<void>;
}

interface RightCode extends Pick<Pending, 'name' | 'slug'> {
  email: string;
  /** The email is somebody's here. `confirmCompanySignUp` makes no company for them. */
  known: boolean;
  /** Too many wrong codes in the last day, so this one may be a guess. */
  guessed: boolean;
}

type Confirmed = 'created' | 'invalid' | { taken: string } | 'full';

/** Sign-in sees the whole install. Even a deactivated person's email is still theirs. */
export async function companyEmailKnown(
  db: Database,
  email: string,
  except?: string,
): Promise<boolean> {
  const [found] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, sql`lower(${email})`), except ? ne(users.id, except) : undefined))
    .limit(1);
  return found !== undefined;
}

// Order requests, guesses and company creation by the same lower-case email, across API instances.
const emailLock = (email: SQLWrapper) =>
  sql`pg_advisory_xact_lock(hashtextextended('company_sign_ups.email:' || ${email}, 0))`;

/** Each request, including a resend, keeps its own code and expiry. */
export async function saveCompanySignUp(
  db: Database,
  { email, lifetimeMs, ...code }: NewCode,
): Promise<void> {
  await forgetOldWrongCodes(db);
  await db
    .delete(signUps)
    .where(
      and(
        lte(signUps.expiresAt, sql`now()`),
        or(isNull(signUps.organisationId), openOrganisation(signUps.organisationId)),
      ),
    );
  const address = sql`lower(${email})`;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select ${emailLock(address)}`);
    await tx.insert(signUps).values({
      ...code,
      email: address,
      expiresAt: sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`,
    });
  });
}

// Lock the email before taking any row lock. A winning confirmation may delete the other
// requests, so recheck the id and its limits in a fresh statement after waiting.
async function takeTry(tx: Transaction, { id, maxTries }: Attempt, verify: Account['verify']) {
  const [locked] = await tx
    .select({ lock: emailLock(signUps.email) })
    .from(signUps)
    .where(eq(signUps.id, id));
  if (!locked) {
    return undefined;
  }
  const [held] = await tx
    .update(signUps)
    .set({ tries: sql`${signUps.tries} + 1` })
    .where(
      and(
        eq(signUps.id, id),
        isNull(signUps.personId),
        lt(signUps.tries, maxTries),
        gt(signUps.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning();
  if (held && !verify(held.codeHash)) {
    await countWrongCode(tx, held.email);
    return undefined;
  }
  return held;
}

/**
 * Trades a right code for another secret, for whoever goes on to confirm. The old code is gone in
 * the same step. A wrong one costs a try, as at confirmation. Undefined when it was not right, and
 * always for a closed company's email.
 */
export function checkCompanySignUp(
  db: Database,
  { lifetimeMs, codeHash, ...attempt }: Attempt & { lifetimeMs: number; codeHash: string },
  verify: (codeHash: string) => boolean,
): Promise<RightCode | undefined> {
  return db.transaction(async (tx) => {
    const pending = await takeTry(tx, attempt, verify);
    if (!pending || (await closedCompanyEmail(tx, pending.email))) {
      return undefined;
    }
    const { id, email, name, slug } = pending;
    const expiresAt = sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`;
    await tx.update(signUps).set({ codeHash, tries: 0, expiresAt }).where(eq(signUps.id, id));
    return {
      email,
      name,
      slug,
      known: await companyEmailKnown(tx, email),
      guessed: await guessedTooOften(tx, email),
    };
  });
}

/** Creations wait for each other here. Only an install with a cap on companies needs it. */
export async function holdCompanyCount(tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('company_sign_ups.capacity', 0))`,
  );
}

/** Holds the count until the end of the transaction, so the last place is given out once. */
export async function atCapacity(tx: Transaction, max: number | undefined): Promise<boolean> {
  if (max === undefined) {
    return false;
  }
  await holdCompanyCount(tx);
  const [row] = await tx.select({ total: count() }).from(organisations);
  return row.total >= max;
}

/** A direct grant in this company only. No bootstrap or recovery of other administrators. */
async function createCompany(
  tx: Transaction,
  pending: Pending,
  { role, displayName }: Confirmation,
) {
  const { name, slug, email } = pending;
  const [company] = await tx
    .insert(organisations)
    .values({ name, slug })
    .onConflictDoNothing({ target: organisations.slug })
    .returning({ id: organisations.id });
  if (!company) {
    return undefined;
  }
  const organisationId = company.id;
  const [person] = await tx
    .insert(users)
    .values({ organisationId, email, displayName: displayName(email) })
    .returning({ id: users.id });
  await insertRole(tx, { organisationId, id: null, requestId: null }, { userId: person.id, role });
  await tx
    .update(signUps)
    .set({ organisationId, personId: person.id })
    .where(eq(signUps.id, pending.id));
  // The winner is linked to its person. Leave expired rows to cleanup, which may already hold them.
  await tx
    .delete(signUps)
    .where(
      and(
        eq(signUps.email, email),
        isNull(signUps.personId),
        gt(signUps.expiresAt, sql`clock_timestamp()`),
      ),
    );
  return { organisationId, personId: person.id, email };
}

class EmailClaimed extends Error {}

export function confirmCompanySignUp(
  db: Database,
  request: Confirmation,
  account: Account,
): Promise<Confirmed> {
  return db
    .transaction<Confirmed>(async (tx) => {
      const pending = await takeTry(tx, request, account.verify);
      if (!pending || (await companyEmailKnown(tx, pending.email))) {
        return 'invalid';
      }
      if (await atCapacity(tx, request.maxCompanies)) {
        return 'full';
      }
      const person = await createCompany(tx, pending, request);
      if (!person) {
        return { taken: pending.slug };
      }
      await account.provision(person);
      // An invite or directory update can commit while we wait for the sign-in server. Two
      // people waiting with one email would prevent either of them from signing in.
      if (await companyEmailKnown(tx, pending.email, person.personId)) {
        throw new EmailClaimed();
      }
      return 'created';
    })
    .catch((error: unknown) => {
      if (error instanceof EmailClaimed) {
        return 'invalid' as const;
      }
      throw error;
    });
}
