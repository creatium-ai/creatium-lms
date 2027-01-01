import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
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

export type LessonAddonRow = Pick<ShownAddon, 'toolId' | 'maker' | 'icon' | 'stopped'> & {
  name: string;
};

/** The same for who makes lessons: by name, and with its icon. */
export const lessonAddons = (
  db: Database,
  organisationId: string,
  listed: readonly string[],
): Promise<LessonAddonRow[]> =>
  db
    .select({
      toolId: ltiAddons.toolId,
      name: ltiTools.name,
      maker: ltiAddons.maker,
      icon: ltiAddons.icon,
      stopped: stopOf(sql`${ltiAddons}`, listed),
    })
    .from(ltiAddons)
    .innerJoin(ltiTools, eq(ltiTools.id, ltiAddons.toolId))
    .where(eq(ltiAddons.organisationId, organisationId))
    .orderBy(asc(ltiTools.name), asc(ltiTools.id));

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
