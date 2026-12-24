import { and, count, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { openOrganisation } from './company-access.js';
import { insertRole } from './people/roles.js';
import { companySignUps as signUps, organisations, organisationSetups, users } from './schema.js';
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

/** The same maximum as organisations_slug_format. Keep a complete suffix even after truncation. */
const SLUG_LENGTH = 40;
const LOOKUP_BATCH = 32;

function numbered(base: string, number: number): string {
  if (number === 1) {
    return base;
  }
  const suffix = `-${number}`;
  return base.slice(0, SLUG_LENGTH - suffix.length).replace(/-$/, '') + suffix;
}

// If the first suggestion has since been taken, continue its sequence. Keep a number that
// belongs to the company's own name when there is no such sequence.
async function sequence(db: Database, slug: string) {
  const match = /^(.+)-([1-9][0-9]*)$/.exec(slug);
  if (match && Number.isSafeInteger(Number(match[2]) + LOOKUP_BATCH)) {
    const [stem] = await db
      .select({ id: organisations.id })
      .from(organisations)
      .where(eq(organisations.slug, match[1]));
    if (stem && Number(match[2]) > 1) {
      return { base: match[1], first: Number(match[2]) };
    }
  }
  return { base: slug, first: 1 };
}

/** The caller checks the base against the reserved names. None ends in a numeric suffix. */
export async function nextCompanySlug(db: Database, slug: string): Promise<string> {
  const { base, first } = await sequence(db, slug);
  for (let start = first; ; start += LOOKUP_BATCH) {
    const choices = Array.from({ length: LOOKUP_BATCH }, (_, i) => numbered(base, start + i));
    const taken = await db
      .select({ slug: organisations.slug })
      .from(organisations)
      .where(inArray(organisations.slug, choices));
    const used = new Set(taken.map(({ slug }) => slug));
    const free = choices.find((slug) => !used.has(slug));
    if (free) {
      return free;
    }
  }
}

/** A resend replaces the id as well as the hash. The unique email serialises it with confirmation. */
export async function saveCompanySignUp(
  db: Database,
  { email, lifetimeMs, ...code }: NewCode,
): Promise<void> {
  await db
    .delete(signUps)
    .where(
      and(
        lte(signUps.expiresAt, sql`now()`),
        or(isNull(signUps.organisationId), openOrganisation(signUps.organisationId)),
      ),
    );
  const fresh = {
    ...code,
    expiresAt: sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`,
  };
  await db
    .insert(signUps)
    .values({ ...fresh, email: sql`lower(${email})` })
    .onConflictDoUpdate({
      target: signUps.email,
      set: { ...fresh, tries: 0 },
      setWhere: isNull(signUps.personId),
    });
}

// Postgres rechecks the conditions after a competing update commits. This also holds the row
// for the rest of confirmation, so a second correct guess cannot provision a second account.
async function takeTry(tx: Transaction, { id, maxTries }: Attempt) {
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
  return held;
}

/**
 * Trades a right code for another secret, for whoever goes on to confirm. The old code is gone in
 * the same step. A wrong one costs a try, as at confirmation. False when it was not right.
 */
export function checkCompanySignUp(
  db: Database,
  { lifetimeMs, codeHash, ...attempt }: Attempt & { lifetimeMs: number; codeHash: string },
  verify: (codeHash: string) => boolean,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const pending = await takeTry(tx, attempt);
    if (!pending || !verify(pending.codeHash) || (await companyEmailKnown(tx, pending.email))) {
      return false;
    }
    const expiresAt = sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`;
    await tx
      .update(signUps)
      .set({ codeHash, tries: 0, expiresAt })
      .where(eq(signUps.id, pending.id));
    return true;
  });
}

async function atCapacity(tx: Transaction, max: number | undefined): Promise<boolean> {
  if (max === undefined) {
    return false;
  }
  // Only an install with a company cap needs to serialise the count and creation of its last slot.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('company_sign_ups.capacity', 0))`,
  );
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
  await tx.insert(organisationSetups).values({ organisationId });
  await tx
    .update(signUps)
    .set({ organisationId, personId: person.id })
    .where(eq(signUps.id, pending.id));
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
      const pending = await takeTry(tx, request);
      if (
        !pending ||
        !account.verify(pending.codeHash) ||
        (await companyEmailKnown(tx, pending.email))
      ) {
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
