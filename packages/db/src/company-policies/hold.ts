import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { type CompanyPolicyRefusal, type CompanyPolicyRefused } from './types.js';

export const refused = (reason: CompanyPolicyRefusal): CompanyPolicyRefused => ({
  ok: false,
  refused: reason,
});

/**
 * One change of what policies a company has, by an admin who still may. They go one after the
 * other, so that the limit is counted and an older version is noticed. Accepting does not wait.
 */
export async function changingPolicies<T>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  change: (tx: Transaction) => Promise<T | CompanyPolicyRefused>,
): Promise<T | CompanyPolicyRefused> {
  try {
    return await changeByHand(db, async (tx) => {
      if (!(await openScene(tx, actor, policy))) {
        return refused('not_allowed');
      }
      await tx.execute(sql`select pg_advisory_xact_lock(
        hashtextextended('company_policies:' || ${actor.organisationId}::uuid::text, 0))`);
      return change(tx);
    });
  } catch (err) {
    if (isBusy(err)) {
      return refused('busy');
    }
    throw err;
  }
}
