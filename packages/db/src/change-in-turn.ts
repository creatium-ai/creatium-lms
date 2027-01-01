import { sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { changeByHand, isBusy } from './change-by-hand.js';
import { openScene } from './people/change.js';
import { type PeopleActor, type PeoplePolicy } from './people/types.js';
import { type Database } from './sign-in.js';

export interface TurnRefused {
  ok: false;
  refused: 'not_allowed' | 'busy';
}
const refused = (reason: TurnRefused['refused']): TurnRefused => ({ ok: false, refused: reason });

/**
 * One change of `what` a company has, by an admin who still may. They go one after the other, so
 * that a limit is counted and an older version is noticed. Reading does not wait.
 */
export async function changeInTurn<T>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  what: string,
  change: (tx: Transaction) => Promise<T>,
): Promise<T | TurnRefused> {
  try {
    return await changeByHand(db, async (tx) => {
      if (!(await openScene(tx, actor, policy))) {
        return refused('not_allowed');
      }
      await tx.execute(sql`select pg_advisory_xact_lock(
        hashtextextended(${what}::text || ':' || ${actor.organisationId}::uuid::text, 0))`);
      return change(tx);
    });
  } catch (err) {
    if (isBusy(err)) {
      return refused('busy');
    }
    throw err;
  }
}
