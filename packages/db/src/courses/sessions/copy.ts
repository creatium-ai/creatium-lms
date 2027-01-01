import { and, asc, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { sessionDates } from '../../schema.js';
import { isComing, type SessionDateValues } from './rows.js';

const WRITTEN = {
  startsAt: sessionDates.startsAt,
  endsAt: sessionDates.endsAt,
  timeZone: sessionDates.timeZone,
  place: sessionDates.place,
  link: sessionDates.link,
  inMeetingRoom: sessionDates.inMeetingRoom,
  places: sessionDates.places,
  leader: sessionDates.leader,
};

/** What goes along with a course: its dates to come, and nobody who signed up. */
export const comingDatesOf = (tx: Transaction, itemIds: readonly string[]) =>
  tx
    .select({ itemId: sessionDates.itemId, ...WRITTEN })
    .from(sessionDates)
    .where(and(inArray(sessionDates.itemId, [...itemIds]), isComing(sql`session_dates`)))
    .orderBy(asc(sessionDates.startsAt), asc(sessionDates.id));

/** For a lesson that is new. A date that has begun by now is left out: nobody could choose it. */
export async function addDates(
  tx: Transaction,
  organisationId: string,
  dates: readonly (SessionDateValues & { itemId: string })[],
): Promise<void> {
  const coming = dates.filter(({ startsAt }) => startsAt.getTime() > Date.now());
  if (coming.length > 0) {
    await tx.insert(sessionDates).values(coming.map((date) => ({ ...date, organisationId })));
  }
}
