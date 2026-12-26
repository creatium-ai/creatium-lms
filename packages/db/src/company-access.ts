import { and, eq, inArray, sql, type SQLWrapper } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { companyArrivals, organisations, users } from './schema.js';
import { type Database } from './sign-in.js';

/** For credentials and work queues that do not go through an LMS sign-in. */
export const openOrganisation = (id: SQLWrapper) =>
  sql`exists (select 1 from organisations o where o.id = ${id} and o.closed_at is null)`;

export class CompanyClosedError extends Error {
  constructor() {
    super('This LMS is closed. Ask the person who runs it.');
  }
}

/** Never cache this decision. A session or job may outlive the company's access. */
export async function requireOpenCompany(db: Database, organisationId: string): Promise<void> {
  const [row] = await db
    .select({ closedAt: organisations.closedAt })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  if (row?.closedAt) {
    throw new CompanyClosedError();
  }
}

type CompanyLock = 'share' | 'no key update';

// Closing takes `no key update` of the same row, so it waits for either lock, and either for it.
async function holdCompany(tx: Transaction, organisationId: string, lock: CompanyLock) {
  const [row] = await tx
    .select({ closedAt: organisations.closedAt })
    .from(organisations)
    .where(eq(organisations.id, organisationId))
    .for(lock);
  return row as typeof row | undefined;
}

/** Order the final write against closure. Use a stronger lock when counting a limited resource. */
export async function holdOpenCompany(
  tx: Transaction,
  organisationId: string,
  lock: CompanyLock,
): Promise<void> {
  if ((await holdCompany(tx, organisationId, lock))?.closedAt) {
    throw new CompanyClosedError();
  }
}

/** The same for a clean-up, which passes over a company that closed: it stays as it is. */
export const isHeldOpen = async (tx: Transaction, organisationId: string): Promise<boolean> =>
  (await holdCompany(tx, organisationId, 'share'))?.closedAt === null;

/** The company of another LMS is about to open here, and this empty one goes then. */
export class MoveFinishingError extends Error {
  /** `waits`: for the old LMS, which may not come back, so trying again in a minute is no use. */
  constructor(readonly waits: boolean) {
    super('A move to this LMS is finishing');
  }
}

/** Whatever is added while the old LMS closes for good would go with the empty company. */
export async function requireNoMoveFinishing(
  db: Database | Transaction,
  organisationId: string,
): Promise<void> {
  const [row] = await db
    .select({ step: companyArrivals.step, trouble: companyArrivals.trouble })
    .from(companyArrivals)
    .where(
      and(
        eq(companyArrivals.organisationId, organisationId),
        inArray(companyArrivals.step, ['finishing', 'opening']),
      ),
    );
  if (row?.step) {
    // The old LMS is closed for good by the time of `opening`: only this server is needed then.
    throw new MoveFinishingError(row.step === 'finishing' && row.trouble !== null);
  }
}

/**
 * A sign-up request must not send a reminder to a closed company's account. Someone who is in an
 * open company as well still gets one.
 */
export async function closedCompanyEmail(db: Database, email: string): Promise<boolean> {
  const [row] = await db
    .select({ closed: sql<boolean | null>`bool_and(${organisations.closedAt} is not null)` })
    .from(users)
    .innerJoin(organisations, eq(organisations.id, users.organisationId))
    .where(sql`${users.email} = lower(${email})`);
  return row.closed === true;
}
