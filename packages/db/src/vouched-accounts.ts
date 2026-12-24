import { asc, eq, inArray, isNull } from 'drizzle-orm';
import { recordAudit } from './audit.js';
import { organisations, signInServices, vouchedAccounts } from './schema.js';
import { type Database } from './sign-in.js';

/** A service or directory that can sign an account in, and its company if it has one. */
export interface Vouched {
  alias: string;
  organisationId: string | null;
}

// Fits in one statement, whatever the number of accounts.
const AT_A_TIME = 1000;

/**
 * Keeps what is known now about one account, and answers that together with all that was kept
 * before. A service that went from one company to another is in the answer for both.
 */
export async function rememberVouched(
  db: Database,
  subject: string,
  now: readonly Vouched[],
): Promise<Vouched[]> {
  const kept: Vouched[] = await db
    .select({ alias: vouchedAccounts.alias, organisationId: vouchedAccounts.organisationId })
    .from(vouchedAccounts)
    .where(eq(vouchedAccounts.subject, subject));
  const added = now.filter(
    ({ alias, organisationId }) =>
      !kept.some((one) => one.alias === alias && one.organisationId === organisationId),
  );
  if (added.length > 0) {
    await db
      .insert(vouchedAccounts)
      .values(added.map(({ alias, organisationId }) => ({ subject, alias, organisationId })))
      .onConflictDoNothing();
  }
  return [...kept, ...added];
}

/** Keeps every account of one company's service, and that this was done for the service. */
export function keepAccountsOf(
  db: Database,
  { alias, organisationId }: { alias: string; organisationId: string },
  subjects: readonly string[],
): Promise<void> {
  return db.transaction(async (tx) => {
    for (let at = 0; at < subjects.length; at += AT_A_TIME) {
      const rows = subjects
        .slice(at, at + AT_A_TIME)
        .map((subject) => ({ subject, alias, organisationId }));
      await tx.insert(vouchedAccounts).values(rows).onConflictDoNothing();
    }
    await tx
      .update(signInServices)
      .set({ accountsKeptAt: new Date() })
      .where(eq(signInServices.alias, alias));
  });
}

/** The services whose accounts were never kept: those that did not sign in yet are not known. */
export async function servicesNotKept(db: Database): Promise<string[]> {
  const found = await db
    .select({ alias: signInServices.alias })
    .from(signInServices)
    .where(isNull(signInServices.accountsKeptAt))
    .orderBy(asc(signInServices.alias));
  return found.map(({ alias }) => alias);
}

export function vouchedFor(db: Database, subject: string) {
  return db
    .select({
      alias: vouchedAccounts.alias,
      slug: organisations.slug,
      since: vouchedAccounts.createdAt,
    })
    .from(vouchedAccounts)
    .leftJoin(organisations, eq(organisations.id, vouchedAccounts.organisationId))
    .where(eq(vouchedAccounts.subject, subject))
    .orderBy(asc(vouchedAccounts.createdAt), asc(vouchedAccounts.alias));
}

/**
 * The operator's word that nobody but the person can sign the account in. Each company it was kept
 * for has the record of it.
 */
export function releaseAccount(db: Database, account: string): Promise<void> {
  return db.transaction(async (tx) => {
    const gone = await tx
      .delete(vouchedAccounts)
      .where(eq(vouchedAccounts.subject, account))
      .returning({ organisationId: vouchedAccounts.organisationId });
    const companies = await tx
      .select({ organisationId: organisations.id })
      .from(organisations)
      .where(
        inArray(
          organisations.id,
          gone.flatMap(({ organisationId }) => organisationId ?? []),
        ),
      );
    for (const { organisationId } of companies) {
      await recordAudit(
        tx,
        { organisationId, id: null, requestId: null },
        {
          action: 'organisation.account_released',
          targetId: organisationId,
          details: { account },
        },
      );
    }
  });
}
