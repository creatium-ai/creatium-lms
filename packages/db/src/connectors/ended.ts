import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { and, inArray, isNotNull, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';

/** Long enough to put back a setting that was lost by mistake. */
export const DAYS_WITHOUT_APP = 7;

interface EndedAccount {
  organisationId: string;
  userId: string | null;
  provider: string;
}

/** One statement, so no key is gone without waiting to be revoked. */
const moveKeys = (tx: Transaction): Promise<EndedAccount[]> =>
  rowsOf<EndedAccount>(
    tx,
    sql`
    with ended as (
      delete from connector_connections c using users u
      where u.id = c.user_id and u.status = 'deactivated'
        and ${openOrganisation(sql`c.organisation_id`)}
      returning c.*
    ), waiting as (
      insert into ended_connector_keys
        (id, organisation_id, user_id, provider, sealed_key, sealed_with, ready_made_client_id)
      select id, organisation_id, user_id, provider, sealed_key, sealed_with, ready_made_client_id
      from ended
    )
    select organisation_id as "organisationId", user_id as "userId", provider from ended`,
  );

/** A record of each, about the person whose account it was. Nobody did it. */
async function recordEnded(tx: Transaction, ended: readonly EndedAccount[]): Promise<void> {
  const companies = new Set(ended.map(({ organisationId }) => organisationId));
  for (const company of companies) {
    const events = ended
      .filter(({ organisationId }) => organisationId === company)
      .map(({ userId, provider }) => ({
        action: 'person.account_disconnected' as const,
        // Never null: a company's own connection has no person and is not ended here.
        targetId: userId as string,
        details: { provider },
      }));
    await recordAudit(tx, nobodyIn(company), events);
  }
}

/**
 * Disconnects the own accounts of everyone who was deactivated or removed. What was read from them
 * is deleted, and their keys wait to be revoked. All of them at once: whoever is active again while
 * the first key is revoked is disconnected already, and connects again.
 */
export function endConnections(db: Database): Promise<void> {
  return db.transaction(async (tx) => recordEnded(tx, await moveKeys(tx)));
}

/**
 * Deletes the accounts that were connected through a ready-made app the server has not had for a
 * week. Nothing could use or renew them any more. `available` are the providers it has one for. The
 * week starts when the app is first missed and is forgotten when it is back. Gives how many went.
 */
export async function removeLeftBehind(db: Database, available: readonly string[]) {
  const { organisationId, userId, provider, readyMadeClientId, appMissingSince } =
    connectorConnections;
  const known = [...available];
  if (known.length > 0) {
    await db
      .update(connectorConnections)
      .set({ appMissingSince: null })
      .where(and(isNotNull(appMissingSince), inArray(provider, known)));
  }
  const missing = and(
    isNotNull(readyMadeClientId),
    isNotNull(userId),
    known.length > 0 ? notInArray(provider, known) : undefined,
    openOrganisation(organisationId),
  );
  await db
    .update(connectorConnections)
    .set({ appMissingSince: sql`now()` })
    .where(and(missing, isNull(appMissingSince)));
  const isOver = lt(appMissingSince, sql`now() - make_interval(days => ${DAYS_WITHOUT_APP})`);
  return db.transaction(async (tx) => {
    const gone = await tx
      .delete(connectorConnections)
      .where(and(missing, isOver))
      .returning({ organisationId, userId, provider });
    await recordEnded(tx, gone);
    return gone.length;
  });
}
