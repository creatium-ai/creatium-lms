// The learner's own accounts, answered the way the API answers them. The provider's sign-in page
// is this mock too: it sends the browser straight back, as someone who clicks "Allow" would be.
import type { ConnectorList, ConnectorState } from '@open-lms/contracts';
import { NOT_VALID, type Answer } from './learning.ts';
import { MOCK_API_PORT } from './personas.ts';

export const SIGN_IN_PATH = '/__provider/sign-in';
const WEB_URL = `http://localhost:${process.env.E2E_WEB_PORT ?? 3000}`;
const PROVIDER = 'google_drive';
const NAME = 'Google Drive';
/** The others an admin added. They are listed, and cannot be opened here. */
const OTHERS = {
  onedrive: 'OneDrive',
  notion: 'Notion',
  google_calendar: 'Google Calendar',
  outlook_calendar: 'Outlook Calendar',
  jira: 'Jira',
  linear: 'Linear',
  github: 'GitHub',
  salesforce: 'Salesforce',
  hubspot: 'HubSpot',
};
const NOW = '2026-12-01T09:00:00.000Z';
const NOT_FOUND: Answer = { ok: false, failure: { status: 404, code: 'not_found' } };

export interface MockConnection {
  /** False when the admins added no connector at all. */
  offered: boolean;
  connected: boolean;
  /** The learner's yes to coaches using what is read. */
  coachesMayUse: boolean;
  /** The one-time state of the sign-in under way. */
  state: string | null;
  /** True while the first read of the account runs. */
  reading: boolean;
  /** How many of the next reads of the list the API fails. */
  failReads: number;
}

function stateOf(
  provider: string,
  name: string,
  { connected, coachesMayUse, reading }: Omit<MockConnection, 'offered' | 'state' | 'failReads'>,
): ConnectorState {
  const at = connected ? NOW : null;
  const known = reading ? 'syncing' : 'connected';
  return {
    provider,
    name,
    status: connected ? known : 'not_connected',
    problem: null,
    connectedAt: at,
    lastSyncedAt: at,
    records: connected ? 42 : 0,
    coachesMayUse: provider.endsWith('_calendar') ? null : coachesMayUse,
  };
}

export function listConnections(connection: MockConnection): Answer {
  if (connection.failReads > 0) {
    connection.failReads -= 1;
    return { ok: false, failure: { status: 503, code: 'unavailable' } };
  }
  if (!connection.offered) {
    return { ok: true, body: { items: [] } satisfies ConnectorList };
  }
  const none = { connected: false, coachesMayUse: false, reading: false };
  const others = Object.entries(OTHERS).map(([id, name]) => stateOf(id, name, none));
  const body: ConnectorList = { items: [stateOf(PROVIDER, NAME, connection), ...others] };
  return { ok: true, body };
}

export function startSignIn(connection: MockConnection, provider: string): Answer {
  if (provider !== PROVIDER) {
    return NOT_FOUND;
  }
  connection.state = crypto.randomUUID();
  const url = `http://localhost:${MOCK_API_PORT}${SIGN_IN_PATH}?state=${connection.state}`;
  return { ok: true, body: { url } };
}

export function finishSignIn(connection: MockConnection, body: unknown): Answer {
  const { state, code } = (body ?? {}) as { state?: string; code?: string };
  if (!state || state !== connection.state || code !== 'allowed') {
    return NOT_VALID;
  }
  connection.state = null;
  connection.connected = true;
  // The page always shows the line about coaches where it shows Connect.
  connection.coachesMayUse = true;
  return { ok: true, body: { provider: PROVIDER, name: NAME } };
}

export function disconnect(connection: MockConnection, provider: string): Answer {
  if (provider !== PROVIDER || !connection.connected) {
    return NOT_FOUND;
  }
  connection.connected = false;
  connection.coachesMayUse = false;
  return { ok: true, body: null };
}

export function answerCoaches(connection: MockConnection, provider: string, body: unknown): Answer {
  if (provider !== PROVIDER || !connection.connected) {
    return NOT_FOUND;
  }
  connection.coachesMayUse = (body as { allowed?: unknown } | null)?.allowed === true;
  return { ok: true, body: null };
}

/** Where the provider's page sends the browser once the person allows access. */
export const allowed = (url: URL): string =>
  `${WEB_URL}/connections/return?state=${url.searchParams.get('state') ?? ''}&code=allowed`;
