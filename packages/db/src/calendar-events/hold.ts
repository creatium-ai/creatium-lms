import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { openScene, roleNames } from '../people/change.js';
import { type PeopleActor } from '../people/types.js';
import { type Database } from '../sign-in.js';
import {
  type CalendarEventRefusal,
  type CalendarEventRefused,
  type EventRights,
  type EventScope,
} from './types.js';

export const refused = (reason: CalendarEventRefusal): CalendarEventRefused => ({
  ok: false,
  refused: reason,
});

/**
 * One change of a company's events, by someone who still may make it. They go one after the other,
 * so that the limit is counted and an older revision is noticed. Reading does not wait.
 */
export async function changingEvents<T>(
  db: Database,
  actor: PeopleActor,
  rights: EventRights,
  change: (tx: Transaction, scope: EventScope) => Promise<T | CalendarEventRefused>,
): Promise<T | CalendarEventRefused> {
  const { organisationId } = actor;
  try {
    return await changeByHand(db, async (tx) => {
      const scene = await openScene(tx, actor, rights.plan);
      if (!scene) {
        return refused('not_allowed');
      }
      await tx.execute(sql`select pg_advisory_xact_lock(
        hashtextextended('calendar_events:' || ${organisationId}::uuid::text, 0))`);
      return change(tx, { organisationId, all: rights.planForAll(roleNames(scene.me)) });
    });
  } catch (err) {
    if (isBusy(err)) {
      return refused('busy');
    }
    throw err;
  }
}
