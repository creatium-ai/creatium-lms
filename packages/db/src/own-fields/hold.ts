import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { faultOf } from '../db-fault.js';
import { type Database } from '../sign-in.js';
import { type InUse, type OwnFieldRefusal, type OwnFieldRefused } from './types.js';

export const refused = (reason: OwnFieldRefusal, inUse?: InUse[]): OwnFieldRefused => ({
  ok: false,
  refused: reason,
  ...(inUse && { inUse }),
});

const TAKEN: ReadonlyMap<string | undefined, OwnFieldRefusal> = new Map([
  ['own_fields_org_about_lower_name', 'name_taken'],
  ['own_field_options_field_lower_name', 'option_taken'],
  // Somebody was given the choice while it was being deleted.
  ['person_field_values_option_field_fk', 'option_in_use'],
] as const);

/**
 * Runs one change of what fields a company has. They go one after the other, so that the limit is
 * counted and an older version is noticed. Other companies do not wait, and nor does reading.
 */
export async function changingFields<T>(
  db: Database,
  organisationId: string,
  change: (tx: Transaction) => Promise<T>,
): Promise<T | OwnFieldRefused> {
  try {
    return await changeByHand(db, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(
        hashtextextended('own_fields:' || ${organisationId}::uuid::text, 0))`);
      return change(tx);
    });
  } catch (err) {
    const reason = isBusy(err) ? 'busy' : TAKEN.get(faultOf(err).constraint);
    if (reason) {
      return refused(reason);
    }
    throw err;
  }
}
