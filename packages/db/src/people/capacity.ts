import { and, count, eq, ne, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { companyLimits, CompanyLimitError } from '../company-limits.js';
import { holdOpenCompany, requireNoMoveFinishing } from '../company-access.js';
import { users } from '../schema.js';
import { type Database } from '../sign-in.js';

// A pending invitation reserves the place. Opening the link and first sign-in only change
// that existing person, so neither needs a second place, even if the limit was since lowered.
async function capacity(db: Database, organisationId: string, limit: number) {
  const [{ used }] = await db
    .select({ used: count() })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), ne(users.status, 'deactivated')));
  return { limit, used, remaining: Math.max(0, limit - used) };
}

/** For the import preview only. All writes check again while holding the organisation row. */
export function peopleCapacity(db: Database, organisationId: string) {
  const { maxPeople } = companyLimits();
  return maxPeople === undefined ? undefined : capacity(db, organisationId, maxPeople);
}

export async function lockedPeopleCapacity(tx: Transaction, organisationId: string, active = true) {
  const limit = active ? companyLimits().maxPeople : undefined;
  // Adding a person applies the rules, which asks for this lock. Taken only then, a writer of a
  // course that holds it and waits for the company would wait for us, and we for it.
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  // Under READ COMMITTED a separate count after the lock sees the last writer's commit.
  // Without a cap the shared lock still prevents closure in the middle of the write.
  await holdOpenCompany(tx, organisationId, limit === undefined ? 'share' : 'no key update');
  // Only now that the company is held: the check before a move finishes holds it too.
  await requireNoMoveFinishing(tx, organisationId);
  return limit === undefined ? undefined : capacity(tx, organisationId, limit);
}

/** Bootstrap can replace a mistyped address. Samples include people who have already left.
 * In these transactions only the final count should decide whether to roll everything back. */
export async function checkPeopleAdded(tx: Transaction, organisationId: string) {
  const room = await lockedPeopleCapacity(tx, organisationId);
  if (room && room.used > room.limit) {
    throw new CompanyLimitError('people', room.limit);
  }
}
