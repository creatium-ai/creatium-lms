import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ltiAddons, ltiTools } from '../schema.js';
import { type Database } from '../sign-in.js';
import { stopOf, type AddonStop } from './stopped.js';

export type AddonRow = typeof ltiAddons.$inferSelect;

export type ShownAddon = AddonRow & { stopped: AddonStop | null };

/** The add-ons of the company, for its list of outside tools. `listed`: the hosts of the server. */
export const addonsOf = (
  db: Database,
  organisationId: string,
  listed: readonly string[],
): Promise<ShownAddon[]> =>
  db
    .select({ ...getTableColumns(ltiAddons), stopped: stopOf(sql`${ltiAddons}`, listed) })
    .from(ltiAddons)
    .where(eq(ltiAddons.organisationId, organisationId));

/** The one of this domain, with the name its tool has now. */
export async function findAddonByDomain(
  db: Database | Transaction,
  organisationId: string,
  domain: string,
): Promise<{ toolId: string; name: string } | undefined> {
  const [found] = await db
    .select({ toolId: ltiAddons.toolId, name: ltiTools.name })
    .from(ltiAddons)
    .innerJoin(ltiTools, eq(ltiTools.id, ltiAddons.toolId))
    .where(and(eq(ltiAddons.organisationId, organisationId), eq(ltiAddons.domain, domain)));
  return found;
}
