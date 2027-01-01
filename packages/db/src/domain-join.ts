import { and, eq, gt, isNull, lt, lte, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { closedCompanyEmail, openOrganisation } from './company-access.js';
import { emailLock } from './company-sign-up.js';
import { joinDomainMember } from './domain-join-member.js';
import { getDomainJoinSettings } from './domain-join-settings.js';
import { domainJoinCodes as codes, organisations } from './schema.js';
import { type Database } from './sign-in.js';

interface Request {
  slug: string;
  id: string;
  email: string;
  codeHash: string;
  lifetimeMs: number;
}

interface Attempt {
  id: string;
  slug: string;
  maxTries: number;
}

interface Account {
  verify: (codeHash: string) => boolean;
  displayName: (email: string) => string;
  provision: Parameters<typeof joinDomainMember>[1]['provision'];
}

/** The company, if this address may join it right now. */
async function companyFor(db: Database, slug: string, email: string) {
  const [company] = await db
    .select({ id: organisations.id, name: organisations.name })
    .from(organisations)
    .where(and(eq(organisations.slug, slug), isNull(organisations.closedAt)));
  if (!company) {
    return undefined;
  }
  const { enabled, canJoin, domains, version } = await getDomainJoinSettings(db, company.id);
  const mayJoin = enabled && canJoin && domains.includes(email.split('@')[1]);
  return mayJoin ? { ...company, version } : undefined;
}

/** Only the mailer gets the name. No join request adds a person, role or account. */
export async function saveDomainJoin(db: Database, request: Request) {
  await db
    .delete(codes)
    .where(and(lte(codes.expiresAt, sql`now()`), openOrganisation(codes.organisationId)));
  const { slug, lifetimeMs, ...code } = request;
  const company = await companyFor(db, slug, code.email);
  if (!company || (await closedCompanyEmail(db, code.email))) {
    return undefined;
  }
  // A settings change from here on makes the version old, which the confirmation refuses.
  await db.insert(codes).values({
    ...code,
    organisationId: company.id,
    version: company.version,
    expiresAt: sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`,
  });
  return company.name;
}

// Two codes for one address wait for each other. The one that comes second finds its row gone.
async function takeTry(tx: Transaction, { id, maxTries }: Attempt, verify: Account['verify']) {
  await tx
    .select({ lock: emailLock(codes.email) })
    .from(codes)
    .where(eq(codes.id, id));
  const [held] = await tx
    .update(codes)
    .set({ tries: sql`${codes.tries} + 1` })
    .where(
      and(eq(codes.id, id), lt(codes.tries, maxTries), gt(codes.expiresAt, sql`clock_timestamp()`)),
    )
    .returning();
  return held && verify(held.codeHash) ? held : undefined;
}

/** A successful proof spends every resend for this company and address in the same transaction. */
export function confirmDomainJoin(db: Database, request: Attempt, account: Account) {
  return db.transaction(async (tx) => {
    const held = await takeTry(tx, request, account.verify);
    if (!held) {
      return undefined;
    }
    const { email, organisationId, version } = held;
    const mayJoin = async () => {
      const company = await companyFor(tx, request.slug, email);
      return company?.id === organisationId && company.version === version;
    };
    if (!(await mayJoin())) {
      return undefined;
    }
    // Expired ones are left to the clean-up, which may hold them already.
    await tx
      .delete(codes)
      .where(
        and(
          eq(codes.organisationId, organisationId),
          eq(codes.email, email),
          gt(codes.expiresAt, sql`now()`),
        ),
      );
    const { displayName, provision } = account;
    const person = { organisationId, email, displayName: displayName(email) };
    return { email, outcome: await joinDomainMember(tx, { ...person, provision, mayJoin }) };
  });
}
