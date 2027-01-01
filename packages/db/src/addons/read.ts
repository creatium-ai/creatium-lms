import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { ltiAddons, ltiTools } from '../schema.js';
import { type Database } from '../sign-in.js';

export type AddonRow = typeof ltiAddons.$inferSelect;

/** The add-ons of the company, for its list of outside tools. */
export const addonsOf = (db: Database, organisationId: string): Promise<AddonRow[]> =>
  db.select().from(ltiAddons).where(eq(ltiAddons.organisationId, organisationId));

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
