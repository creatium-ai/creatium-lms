import { createHash } from 'node:crypto';
import { and, count, eq, gt, lte, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { companySignUpWrongCodes as wrongCodes } from './schema.js';
import { type Database } from './sign-in.js';

/** After these, a right code may be a guess. The sign-in page has its own limits and lock. */
const MOST_WRONG = 10;
const aDayAgo = sql`clock_timestamp() - interval '1 day'`;
const digestOf = (email: string): string => createHash('sha256').update(email).digest('hex');

/** Call it while the email's sign-up is held, so codes typed at the same moment are all counted. */
export async function countWrongCode(tx: Transaction, email: string): Promise<void> {
  await tx.insert(wrongCodes).values({ emailHash: digestOf(email) });
}

/** Over all codes of the last day. A new code, or a right one, does not start the count again. */
export async function guessedTooOften(tx: Transaction, email: string): Promise<boolean> {
  const [row] = await tx
    .select({ wrong: count() })
    .from(wrongCodes)
    .where(and(eq(wrongCodes.emailHash, digestOf(email)), gt(wrongCodes.typedAt, aDayAgo)));
  return row.wrong >= MOST_WRONG;
}

export async function forgetOldWrongCodes(db: Database): Promise<void> {
  await db.delete(wrongCodes).where(lte(wrongCodes.typedAt, aDayAgo));
}
