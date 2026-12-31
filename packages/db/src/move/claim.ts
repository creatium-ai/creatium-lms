import { and, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { companyArrivals as arrivals } from '../schema/company-arrivals.js';
import type { Database } from '../sign-in.js';
import type { Arrival } from './arrival.js';

/** A server that says nothing for this long has lost the copy to another one. */
export const LEASE = sql`clock_timestamp() + interval '1 minute'`;

/** Starts the copy, or goes on with one that stopped. False: there is nothing to start. */
export async function startArrival(db: Database, organisationId: string): Promise<boolean> {
  const started = await db
    .update(arrivals)
    .set({
      trouble: null,
      troubleFile: null,
      step: sql`case when ${arrivals.step} = 'connected' then 'copying' else ${arrivals.step} end`,
    })
    .where(
      and(
        eq(arrivals.organisationId, organisationId),
        ne(arrivals.step, 'canceling'),
        or(eq(arrivals.step, 'connected'), isNotNull(arrivals.trouble)),
      ),
    )
    .returning({ id: arrivals.organisationId });
  return started.length === 1;
}

/**
 * What goes on by itself with trouble: both LMSs may be closed when the old one does not answer in
 * the last step, and when only the opening is left. The files of a canceled move have to go too.
 */
const goesOnByItself = or(
  inArray(arrivals.step, ['opening', 'canceling']),
  and(eq(arrivals.step, 'finishing'), eq(arrivals.trouble, 'later')),
);

const canContinue = and(
  ne(arrivals.step, 'connected'),
  or(isNull(arrivals.trouble), goesOnByItself),
);

export type ImportState = 'none' | 'blocked' | 'ready';

export async function importState(db: Database, lock = false): Promise<ImportState> {
  const query = db
    .select({ blocked: sql<boolean>`not (${canContinue})` })
    .from(arrivals)
    .limit(1);
  const [arrival] = await (lock ? query.for('share') : query);
  if (!arrival) {
    return 'none';
  }
  return arrival.blocked ? 'blocked' : 'ready';
}

/**
 * Gives this server a copy that nobody works on, if there is one. Any other with trouble waits for
 * the admin.
 */
export async function claimArrival(db: Database, worker: string): Promise<Arrival | undefined> {
  const [claimed] = await db
    .update(arrivals)
    .set({ worker, workerUntil: LEASE })
    .where(
      and(
        canContinue,
        or(isNull(arrivals.workerUntil), lt(arrivals.workerUntil, sql`clock_timestamp()`)),
      ),
    )
    .returning();
  return claimed;
}
