import { and, asc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { connectorApps, connectorConnections, connectorRecords } from '../schema.js';
import { type Database } from '../sign-in.js';
import { whyNotThrough, type MadeThrough } from './app-connections.js';
import { appOf } from './apps.js';
import { finishRefusal } from './sign-ins.js';
import { settleConsents, stillStands, type CoachSource, type CoachYes } from './coach-use.js';

export interface SealedKey {
  sealedKey: string;
  sealedWith: string;
}

/** Whose connections: one person's own, or the organisation's when no person is named. */
export interface ConnectionOwner {
  organisationId: string;
  userId?: string;
}

// The sealed key is left out on purpose: only a sync reads it.
const summary = {
  provider: connectorConnections.provider,
  problem: connectorConnections.problem,
  connectedAt: connectorConnections.connectedAt,
  lastSyncedAt: connectorConnections.lastSyncedAt,
  coachesMayUse: connectorConnections.coachesMayUse,
};
type ConnectionRow = typeof connectorConnections.$inferSelect;
export type ConnectorConnection = Pick<ConnectionRow, keyof typeof summary> & { records: number };

const ownedBy = ({ organisationId, userId }: ConnectionOwner) =>
  and(
    eq(connectorConnections.organisationId, organisationId),
    userId === undefined
      ? isNull(connectorConnections.userId)
      : eq(connectorConnections.userId, userId),
  );

const connectionOf = (owner: ConnectionOwner, provider: string) =>
  and(ownedBy(owner), eq(connectorConnections.provider, provider));

export async function listConnections(db: Database, owner: ConnectionOwner) {
  const linked = eq(connectorRecords.connectionId, connectorConnections.id);
  const count = db.$count(connectorRecords, linked);
  return db
    .select({ ...summary, records: count })
    .from(connectorConnections)
    .where(ownedBy(owner))
    .orderBy(asc(connectorConnections.provider));
}

type NewConnection = SealedKey & { provider: string; readyMadeClientId?: string | null };
type OwnConnection = NewConnection &
  MadeThrough & {
    /** What the person said yes to by connecting, and when. Left out when they were not asked. */
    agreed?: CoachYes;
  };

// The new key may open another account at the provider, so what the old one read goes, and a
// sync still running with it can no longer save.
async function putConnection(
  tx: Transaction,
  { organisationId, userId }: ConnectionOwner,
  { provider, sealedKey, sealedWith, readyMadeClientId = null }: NewConnection,
  mayUse: boolean | null = null,
): Promise<{ id: string; coachesMayUse: boolean | null }> {
  const fresh = {
    sealedKey,
    sealedWith,
    readyMadeClientId,
    appMissingSince: null,
    problem: null,
    connectedAt: sql`now()`,
    lastSyncedAt: null,
    nextSyncAt: sql`now()`,
    syncClaim: null,
  };
  const { organisationId: org, provider: name, userId: person } = connectorConnections;
  // Connecting again never changes an answer the person already gave.
  const kept = sql`coalesce(${connectorConnections.coachesMayUse}, excluded.coaches_may_use)`;
  const [saved] = await tx
    .insert(connectorConnections)
    .values({ organisationId, userId, provider, ...fresh, coachesMayUse: mayUse })
    .onConflictDoUpdate({ target: [org, name, person], set: { ...fresh, coachesMayUse: kept } })
    .returning({
      id: connectorConnections.id,
      coachesMayUse: connectorConnections.coachesMayUse,
    });
  await tx.delete(connectorRecords).where(eq(connectorRecords.connectionId, saved.id));
  return saved;
}

/** Connects the organisation, or replaces the key of its connection. */
export function saveConnection(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  connection: NewConnection,
): Promise<'saved' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    const { id: targetId } = await putConnection(tx, { organisationId }, connection);
    const details = { provider: connection.provider };
    await recordAudit(tx, actor, { action: 'connector.connected', targetId, details });
    return 'saved';
  });
}

/** Connects a person's own account, while their organisation still has the app for it. */
export function saveOwnConnection(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { agreed, ...connection }: OwnConnection,
  finishId?: string,
): Promise<'saved' | 'not_allowed' | 'no_app' | 'other_app' | 'revoking' | 'invalidated'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId, id: userId } = actor;
    // Held until this is saved, so an admin removing the app also finds this connection.
    const [app] = await tx
      .select({ clientId: connectorApps.clientId })
      .from(connectorApps)
      .where(appOf(organisationId, connection.provider))
      .for('share');
    const problem = whyNotThrough(app, connection);
    if (problem) {
      return problem;
    }
    const person = { organisationId, userId };
    const refused = await finishRefusal(tx, person, connection.provider, finishId);
    if (refused) {
      return refused;
    }
    // They may have said no in the meantime, on another page.
    const mayUse = agreed?.to.length ? await stillStands(tx, person, agreed) : null;
    const { id: targetId, coachesMayUse } = await putConnection(tx, person, connection, mayUse);
    if (agreed && coachesMayUse) {
      await settleConsents(tx, person, agreed.to, true);
    }
    const details = { provider: connection.provider };
    await recordAudit(tx, actor, { action: 'connector.own_connected', targetId, details });
    return 'saved';
  });
}

export interface RemovedKey extends SealedKey {
  readyMadeClientId: string | null;
}
export type Removal = { removed: RemovedKey } | { refused: 'not_allowed' | 'not_found' };

export interface Leaving {
  provider: string;
  own: boolean;
  /** What coaches could use of an own connection. Without another one for it, that ends too. */
  sources?: readonly CoachSource[];
}

/** Deletes the key and every record it read. The sealed key is returned, to be revoked. */
export function removeConnection(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { provider, own, sources = [] }: Leaving,
): Promise<Removal> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return { refused: 'not_allowed' };
    }
    const owner = { organisationId: actor.organisationId, userId: own ? actor.id : undefined };
    const [gone] = await tx
      .delete(connectorConnections)
      .where(connectionOf(owner, provider))
      .returning({
        id: connectorConnections.id,
        sealedKey: connectorConnections.sealedKey,
        sealedWith: connectorConnections.sealedWith,
        readyMadeClientId: connectorConnections.readyMadeClientId,
      });
    if (!gone) {
      return { refused: 'not_found' };
    }
    if (own) {
      const person = { organisationId: actor.organisationId, userId: actor.id };
      await settleConsents(tx, person, sources, false);
    }
    await recordAudit(tx, actor, {
      action: own ? 'connector.own_disconnected' : 'connector.disconnected',
      targetId: gone.id,
      details: { provider },
    });
    const { id: _, ...removed } = gone;
    return { removed };
  });
}

/**
 * Makes a connection due now. One whose sync is still running is left to finish. One whose key is
 * refused waits for a new sign-in: a read could only hide that behind another problem.
 */
export async function requestSync(
  db: Database,
  owner: ConnectionOwner,
  provider: string,
): Promise<boolean> {
  const target = connectionOf(owner, provider);
  const idle = or(
    isNull(connectorConnections.syncClaim),
    lte(connectorConnections.nextSyncAt, sql`now()`),
  );
  const mayWork = sql`${connectorConnections.problem} is distinct from 'key_refused'`;
  await db
    .update(connectorConnections)
    .set({ nextSyncAt: sql`now()` })
    .where(and(target, idle, mayWork));
  const found = await db
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(target);
  return found.length > 0;
}
