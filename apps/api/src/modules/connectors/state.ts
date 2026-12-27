import { type PersonalProvider } from '@open-lms/connectors';
import { type ConnectorState } from '@open-lms/contracts';
import { type ConnectorConnection } from '@open-lms/db';
import { isForCoaches } from './coach-use.js';

// Tried again by itself: connecting again would not help.
const ON_ITS_OWN: ReadonlySet<string> = new Set(['unavailable', 'app_refused']);

function statusOf({ problem, lastSyncedAt }: ConnectorConnection): ConnectorState['status'] {
  if (problem) {
    return ON_ITS_OWN.has(problem) ? 'failed' : 'needs_reconnecting';
  }
  return lastSyncedAt ? 'connected' : 'syncing';
}

/** One provider as people see it, with its connection when there is one. */
export function stateOf(
  personal: PersonalProvider,
  connection: ConnectorConnection | undefined,
): ConnectorState {
  const { id, name } = personal;
  const coachesMayUse = isForCoaches(personal) ? (connection?.coachesMayUse ?? false) : null;
  if (!connection) {
    const none = { problem: null, connectedAt: null, lastSyncedAt: null, records: 0 };
    return { provider: id, name, status: 'not_connected', coachesMayUse, ...none };
  }
  return {
    provider: id,
    name,
    status: statusOf(connection),
    problem: connection.problem,
    connectedAt: connection.connectedAt.toISOString(),
    lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null,
    records: connection.records,
    coachesMayUse,
  };
}
