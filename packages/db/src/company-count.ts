import { count, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { organisations } from './schema.js';
import { type Database } from './sign-in.js';

/** Creations wait for each other here. Only an install with a cap on companies needs it. */
export async function holdCompanyCount(tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('company_sign_ups.capacity', 0))`,
  );
}

/** Every company there is, as the limit counts them: closed ones too. */
export async function companyCount(db: Database): Promise<number> {
  const [row] = await db.select({ total: count() }).from(organisations);
  return row.total;
}

/**
 * Holds the count until the end of the transaction, so the last place is given out once. Gives how
 * many companies there are with the new one, and nothing where there is no limit.
 */
export async function takePlace(
  tx: Transaction,
  max: number | undefined,
): Promise<number | 'full' | undefined> {
  if (max === undefined) {
    return undefined;
  }
  await holdCompanyCount(tx);
  const total = await companyCount(tx);
  return total >= max ? 'full' : total + 1;
}
