import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { connectorApps, connectorConnections } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type DueConnection } from './sync.js';

/** When the app of a connection was saved, which tells one version of it from another. */
export function appSavedAt(db: Database) {
  const { organisationId, provider, savedAt } = connectorApps;
  const app = db
    .select({ savedAt })
    .from(connectorApps)
    .where(
      and(
        eq(organisationId, connectorConnections.organisationId),
        eq(provider, connectorConnections.provider),
      ),
    );
  return sql<Date | null>`(${app})`.mapWith(savedAt);
}

/**
 * Whether the admin saved the app since a sync began, so that it may have used the one before. Waits
 * for a save that is under way, and holds the app until the sync is noted.
 */
export async function isAppNewer(
  tx: Transaction,
  { organisationId, provider, appSavedAt: used }: DueConnection,
): Promise<boolean> {
  const [app] = await tx
    .select({ savedAt: connectorApps.savedAt })
    .from(connectorApps)
    .where(
      and(eq(connectorApps.organisationId, organisationId), eq(connectorApps.provider, provider)),
    )
    .for('share');
  const now = (app as typeof app | undefined)?.savedAt;
  return now !== undefined && now.getTime() !== used?.getTime();
}

/**
 * Somebody was read through the app, so it is not what stops the others. They are tried again at
 * the time that was planned.
 */
export async function noteAppWorks(
  tx: Transaction,
  { organisationId, provider }: DueConnection,
): Promise<void> {
  const refused = tx
    .select({ id: connectorConnections.id })
    .from(connectorConnections)
    .where(
      and(
        eq(connectorConnections.organisationId, organisationId),
        eq(connectorConnections.provider, provider),
        isNotNull(connectorConnections.userId),
        eq(connectorConnections.problem, 'app_refused'),
      ),
    )
    // One that is held is being noted itself. Two that wait for each other would never end.
    .for('update', { skipLocked: true });
  await tx
    .update(connectorConnections)
    .set({ problem: 'unavailable' })
    .where(inArray(connectorConnections.id, refused));
}
