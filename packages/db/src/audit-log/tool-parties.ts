import { and, eq, inArray } from 'drizzle-orm';
import { ltiPlatformKeys, ltiTools } from '../schema.js';
import { type Lookup } from './lookup.js';

export const tools: Lookup = async (tx, organisationId, ids) => {
  const rows = await tx
    .select({ id: ltiTools.id, name: ltiTools.name, removedAt: ltiTools.removedAt })
    .from(ltiTools)
    .where(and(eq(ltiTools.organisationId, organisationId), inArray(ltiTools.id, ids)));
  return rows.map((row) => [
    row.id,
    { name: row.name, status: row.removedAt ? 'removed' : 'active' },
  ]);
};

// The keys belong to the install, not to an organisation, and have no name.
export const platformKeys: Lookup = async (tx, _organisationId, ids) => {
  const rows = await tx
    .select({ kid: ltiPlatformKeys.kid })
    .from(ltiPlatformKeys)
    .where(inArray(ltiPlatformKeys.kid, ids));
  return rows.map((row) => [row.kid, { name: null, status: 'active' }]);
};
