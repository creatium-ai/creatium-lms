import { and, eq, inArray } from 'drizzle-orm';
import { webhookEndpoints } from '../schema.js';
import { hostOf } from '../webhooks/parts.js';
import { type Lookup } from './lookup.js';

// The rest of an address can hold a key, so one goes by its host.
export const webhooks: Lookup = async (tx, organisationId, ids) => {
  const { id, url, organisationId: owner } = webhookEndpoints;
  const rows = await tx
    .select({ id, url })
    .from(webhookEndpoints)
    .where(and(eq(owner, organisationId), inArray(id, ids)));
  return rows.map((row) => [row.id, { name: hostOf(row.url), status: 'active' }]);
};
