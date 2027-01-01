import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { type BadgeRefusal, type BadgeRefused } from './types.js';

export const refused = (reason: BadgeRefusal): BadgeRefused => ({ ok: false, refused: reason });

/**
 * One change of the badges of a company, by an admin who still may. They go one after the other, so
 * that the limit is counted and an older version is noticed. Finishing a course does not wait.
 */
export async function changingBadges<T>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  change: (tx: Transaction) => Promise<T | BadgeRefused>,
): Promise<T | BadgeRefused> {
  try {
    return await changeByHand(db, async (tx) => {
      if (!(await openScene(tx, actor, policy))) {
        return refused('not_allowed');
      }
      await tx.execute(sql`select pg_advisory_xact_lock(
        hashtextextended('badges:' || ${actor.organisationId}::uuid::text, 0))`);
      return change(tx);
    });
  } catch (err) {
    if (isBusy(err)) {
      return refused('busy');
    }
    throw err;
  }
}
