import type { ClientResult } from '../_client/learner-api';
import { readConnectors } from '../_client/my-settings';
import type { Connector } from '../_learning/model';
import { connectorOf } from './connection-copy';

/** The person's accounts as they are stored now, in the shape a page shows. */
export async function readItems(): Promise<ClientResult<readonly Connector[]>> {
  const now = await readConnectors();
  return now.ok ? { ok: true, data: now.data.items.map(connectorOf) } : now;
}
