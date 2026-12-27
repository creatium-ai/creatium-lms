import { openOrganisation } from '../company-access.js';
import { and, inArray, isNotNull, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';

/** Long enough to put back a setting that was lost by mistake. */
export const DAYS_WITHOUT_APP = 7;

/**
 * Deletes the accounts that were connected through a ready-made app the server has not had for a
 * week. Nothing could use or renew them any more. `available` are the providers it has one for. The
 * week starts when the app is first missed and is forgotten when it is back. Gives how many went.
 */
export async function removeLeftBehind(db: Database, available: readonly string[]) {
  const { organisationId, provider, readyMadeClientId, appMissingSince } = connectorConnections;
  const known = [...available];
  if (known.length > 0) {
    await db
      .update(connectorConnections)
      .set({ appMissingSince: null })
      .where(and(isNotNull(appMissingSince), inArray(provider, known)));
  }
  const missing = and(
    isNotNull(readyMadeClientId),
    known.length > 0 ? notInArray(provider, known) : undefined,
    openOrganisation(organisationId),
  );
  await db
    .update(connectorConnections)
    .set({ appMissingSince: sql`now()` })
    .where(and(missing, isNull(appMissingSince)));
  const gone = await db
    .delete(connectorConnections)
    .where(
      and(missing, lt(appMissingSince, sql`now() - make_interval(days => ${DAYS_WITHOUT_APP})`)),
    )
    .returning({ id: connectorConnections.id });
  return gone.length;
}
