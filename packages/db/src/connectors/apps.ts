import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { connectorApps, connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type SealedKey } from './connections.js';

/** An app the organisation registered itself. */
export interface OwnApp extends SealedKey {
  provider: string;
  clientId: string;
}

/** It uses the server's ready-made app, so nothing about that one is kept here. */
export interface ReadyMadeChoice {
  provider: string;
  clientId: null;
}
export type SavedApp = OwnApp | ReadyMadeChoice;

// Nothing of a ready-made app is stored: these are emptied when a company changes to it.
const detailsOf = (app: SavedApp) => {
  if (app.clientId === null) {
    return { clientId: null, sealedKey: null, sealedWith: null };
  }
  const { clientId, sealedKey, sealedWith } = app;
  return { clientId, sealedKey, sealedWith };
};

/** When the app the admin saw was saved; null for none. Left out, nothing is compared. */
export type SeenApp = Date | null | undefined;

export const appOf = (organisationId: string, provider: string) =>
  and(eq(connectorApps.organisationId, organisationId), eq(connectorApps.provider, provider));

/** The apps an organisation set up, with how many people use each. Never the secret. */
export async function listApps(db: Database, organisationId: string) {
  const { lastSyncedAt } = connectorConnections;
  const theirs = and(
    eq(connectorConnections.organisationId, connectorApps.organisationId),
    eq(connectorConnections.provider, connectorApps.provider),
    isNotNull(connectorConnections.userId),
  );
  return db
    .select({
      provider: connectorApps.provider,
      clientId: connectorApps.clientId,
      savedAt: connectorApps.savedAt,
      people: db.$count(connectorConnections, theirs),
      lastSyncedAt:
        sql<Date | null>`(select max(${lastSyncedAt}) from ${connectorConnections} where ${theirs})`.mapWith(
          lastSyncedAt,
        ),
    })
    .from(connectorApps)
    .where(eq(connectorApps.organisationId, organisationId))
    .orderBy(asc(connectorApps.provider));
}
export type ConnectorApp = Awaited<ReturnType<typeof listApps>>[number];

export async function findApp(
  db: Database,
  organisationId: string,
  provider: string,
): Promise<SavedApp | undefined> {
  const [app] = await db
    .select({
      provider: connectorApps.provider,
      clientId: connectorApps.clientId,
      sealedKey: connectorApps.sealedKey,
      sealedWith: connectorApps.sealedWith,
    })
    .from(connectorApps)
    .where(and(appOf(organisationId, provider), openOrganisation(connectorApps.organisationId)));
  if (!app) {
    return undefined;
  }
  const { clientId, sealedKey, sealedWith } = app;
  return clientId === null || sealedKey === null || sealedWith === null
    ? { provider, clientId: null }
    : { provider, clientId, sealedKey, sealedWith };
}

// A token works only with the app it was made through, so these people have to connect again. They
// are told at once, not after the next read failed.
async function endOthers(
  tx: Transaction,
  organisationId: string,
  { provider, clientId }: SavedApp,
) {
  const { readyMadeClientId } = connectorConnections;
  await tx
    .update(connectorConnections)
    .set({ problem: 'key_refused', nextSyncAt: null, syncClaim: null })
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, provider),
        isNotNull(connectorConnections.userId),
        clientId === null ? isNull(readyMadeClientId) : isNotNull(readyMadeClientId),
      ),
    );
}

// JavaScript keeps milliseconds and the database more, so the times are compared here.
async function isAsSeen(
  tx: Transaction,
  organisationId: string,
  provider: string,
  seen: SeenApp,
): Promise<boolean> {
  if (seen === undefined) {
    return true;
  }
  const [app] = await tx
    .select({ savedAt: connectorApps.savedAt })
    .from(connectorApps)
    .where(appOf(organisationId, provider))
    .for('update');
  return app?.savedAt.getTime() === seen?.getTime();
}

/**
 * Saves the app, or replaces it. People stay connected when only its secret is new. Changing between
 * an own app and the ready-made one makes them connect again.
 */
export function saveApp(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  app: SavedApp,
  seen?: SeenApp,
): Promise<'saved' | 'not_allowed' | 'changed'> {
  const { provider } = app;
  const details = detailsOf(app);
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    if (!(await isAsSeen(tx, actor.organisationId, provider, seen))) {
      return 'changed';
    }
    const [saved] = await tx
      .insert(connectorApps)
      .values({ organisationId: actor.organisationId, provider, ...details })
      .onConflictDoUpdate({
        target: [connectorApps.organisationId, connectorApps.provider],
        set: { ...details, savedAt: sql`now()` },
        // Someone else added one after the look above, which had no row to hold on to.
        setWhere: seen === null ? sql`false` : undefined,
      })
      .returning({ id: connectorApps.id });
    if (!saved) {
      return 'changed';
    }
    await endOthers(tx, actor.organisationId, app);
    await recordAudit(tx, actor, {
      action: 'connector_app.saved',
      targetId: saved.id,
      details: { provider },
    });
    return 'saved';
  });
}

/** Removes the app and every person's connection made through it, which cannot work without it. */
export function removeApp(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  provider: string,
  seen?: SeenApp,
): Promise<'removed' | 'not_allowed' | 'not_found' | 'changed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    if (!(await isAsSeen(tx, actor.organisationId, provider, seen))) {
      return 'changed';
    }
    const [removed] = await tx
      .delete(connectorApps)
      .where(appOf(actor.organisationId, provider))
      .returning({ id: connectorApps.id });
    if (!removed) {
      return 'not_found';
    }
    await tx
      .delete(connectorConnections)
      .where(
        and(
          eq(connectorConnections.organisationId, actor.organisationId),
          eq(connectorConnections.provider, provider),
          isNotNull(connectorConnections.userId),
        ),
      );
    await recordAudit(tx, actor, {
      action: 'connector_app.removed',
      targetId: removed.id,
      details: { provider },
    });
    return 'removed';
  });
}

/** Stores the same app secret sealed with the install's new key, unless it changed meanwhile. */
export async function resealApp(
  db: Database,
  organisationId: string,
  old: OwnApp,
  next: SealedKey,
): Promise<void> {
  await db
    .update(connectorApps)
    .set({ sealedKey: next.sealedKey, sealedWith: next.sealedWith })
    .where(
      and(
        appOf(organisationId, old.provider),
        eq(connectorApps.sealedKey, old.sealedKey),
        openOrganisation(connectorApps.organisationId),
      ),
    );
}
