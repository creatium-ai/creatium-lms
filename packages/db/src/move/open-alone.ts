import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { companyArrivals as arrivals } from '../schema.js';
import { type Database } from '../sign-in.js';

/**
 * Lets a company open here without the yes of its old LMS, for the operator who knows that the old
 * one is gone. Everything is here and was checked by then. Only a move that has waited for the old
 * LMS for a while can be opened like this. False: there is no such move.
 */
export async function openWithoutOldLms(db: Database, slug: string): Promise<boolean> {
  const arriving = sql`${arrivals.arrivingId} in (
    select id from organisations where slug = ${slug} and closed_at is not null)`;
  const opened = await db
    .update(arrivals)
    // The server that waits for the old LMS loses the move, so another try can open it at once.
    .set({ step: 'opening', trouble: null, worker: null, workerUntil: null })
    .where(
      and(
        arriving,
        eq(arrivals.step, 'finishing'),
        isNotNull(arrivals.trouble),
        isNotNull(arrivals.personId),
      ),
    )
    .returning({ id: arrivals.organisationId });
  return opened.length === 1;
}
