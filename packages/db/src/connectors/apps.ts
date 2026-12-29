import { and, asc, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { connectorApps, connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';
import { endAll, endOthers, isAppRefused, readRefusedAgain } from './app-connections.js';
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
      refused: isAppRefused(db, theirs),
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

// Two admins who add the first app have no row to hold. The second waits, and then sees the first.
const oneAtATime = (tx: Transaction, organisationId: string, provider: string) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`connector_apps:${organisationId}:${provider}`}, 0))`,
  );

/** The app that is there now, held until the change is made. */
async function holdApp(tx: Transaction, organisationId: string, provider: string) {
  const [app] = await tx
    .select({ savedAt: connectorApps.savedAt, clientId: connectorApps.clientId })
    .from(connectorApps)
    .where(appOf(organisationId, provider))
    .for('update');
  return app as typeof app | undefined;
}

// JavaScript keeps milliseconds and the database more, so the times are compared here.
const isAsSeen = (app: { savedAt: Date } | undefined, seen: SeenApp): boolean =>
  seen === undefined || app?.savedAt.getTime() === seen?.getTime();

/** Which app that is there already is written over. */
function replaces({ clientId }: SavedApp, seen: SeenApp): SQL | undefined {
  if (seen === null) {
    // Someone else added one after the look at it, which had no row to hold on to.
    return sql`false`;
  }
  // The ready-made app chosen again changes nothing. An own one may have a new secret.
  return clientId === null ? isNotNull(connectorApps.clientId) : undefined;
}

/**
 * Saves the app, or replaces it. People stay connected when only its secret is new. Changing to
 * another app, an own one or the ready-made one, makes them connect again.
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
    await oneAtATime(tx, actor.organisationId, provider);
    const before = await holdApp(tx, actor.organisationId, provider);
    if (!isAsSeen(before, seen)) {
      return 'changed';
    }
    const [saved] = await tx
      .insert(connectorApps)
      .values({ organisationId: actor.organisationId, provider, ...details })
      .onConflictDoUpdate({
        target: [connectorApps.organisationId, connectorApps.provider],
        set: { ...details, savedAt: sql`now()` },
        setWhere: replaces(app, seen),
      })
      .returning({ id: connectorApps.id });
    if (!saved) {
      return seen === null ? 'changed' : 'saved';
    }
    await endOthers(tx, actor.organisationId, { ...app, before: before?.clientId });
    await recordAudit(tx, actor, {
      action: 'connector_app.saved',
      targetId: saved.id,
      details: { provider },
    });
    await readRefusedAgain(tx, actor.organisationId, provider);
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
    if (!isAsSeen(await holdApp(tx, actor.organisationId, provider), seen)) {
      return 'changed';
    }
    const [removed] = await tx
      .delete(connectorApps)
      .where(appOf(actor.organisationId, provider))
      .returning({ id: connectorApps.id });
    if (!removed) {
      return 'not_found';
    }
    const ended = await endAll(tx, actor.organisationId, provider);
    await recordAudit(tx, actor, {
      action: 'connector_app.removed',
      targetId: removed.id,
      details: { provider, disconnected: String(ended) },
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
