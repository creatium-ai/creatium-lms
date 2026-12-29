// The connectors an admin adds and removes: the same paths, permission and answers as the real API
// (apps/api/src/routes/connector-apps.ts). Each session has a list of its own.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ConnectorAppList } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const PATH = '/admin/connector-apps';
const PROVIDERS = {
  google_drive: 'Google Drive',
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
const SAVED_AT = '2026-12-01T09:00:00.000Z';
const RETURN_URL = 'https://lms.example.test/connections/return';

/** What this server has a ready-made app for. */
const READY_MADE = 'linear';

/** The client ID saved for each provider; null while it uses the ready-made app. */
type Apps = Map<string, string | null>;
const sessions = new Map<string, Apps>();

function appsOf(token: string): Apps {
  const apps: Apps = sessions.get(token) ?? new Map([['salesforce', 'example-client']]);
  sessions.set(token, apps);
  return apps;
}

function list(apps: Apps): ConnectorAppList {
  const items = Object.entries(PROVIDERS).map(([provider, name]) => {
    const clientId = apps.get(provider) ?? null;
    const savedAt = apps.has(provider) ? SAVED_AT : null;
    const kind = clientId === null ? ('ready_made' as const) : ('own' as const);
    return {
      provider,
      name,
      returnUrl: RETURN_URL,
      clientId,
      readyMade: provider === READY_MADE,
      uses: apps.has(provider) ? kind : null,
      savedAt,
      people: provider === 'salesforce' && clientId !== null ? 3 : 0,
      lastSyncedAt: provider === 'salesforce' ? savedAt : null,
      refused: false,
    };
  });
  return { items };
}

export const isConnectorAppsPath = (pathname: string): boolean =>
  pathname === PATH || pathname.startsWith(`${PATH}/`);

async function save(req: IncomingMessage, apps: Apps, path: string): Promise<Answer> {
  if (path === `${READY_MADE}/ready-made`) {
    apps.set(READY_MADE, null);
    return { status: 204, body: null };
  }
  if (!Object.hasOwn(PROVIDERS, path)) {
    return failure('not_found');
  }
  const { clientId } = (await readJson(req)) as { clientId: string };
  apps.set(path, clientId);
  return { status: 204, body: null };
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if (!('token' in caller)) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('context.manage')) {
    return failure('forbidden');
  }
  const apps = appsOf(caller.token);
  const provider = url.pathname.slice(PATH.length + 1);
  if (req.method === 'GET' && provider === '') {
    return { status: 200, body: list(apps) };
  }
  if (req.method === 'PUT') {
    return save(req, apps, provider);
  }
  return req.method === 'DELETE' && apps.delete(provider)
    ? { status: 204, body: null }
    : failure('not_found');
}

export async function answerConnectorApps(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const result = await answer(req, url);
  if (result.status === 204) {
    res.writeHead(204).end();
  } else {
    send(res, result);
  }
}
