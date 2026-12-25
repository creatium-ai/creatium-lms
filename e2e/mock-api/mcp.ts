import type { IncomingMessage, ServerResponse } from 'node:http';
import type { McpConnection, McpSettings, UpdateMcpSettings } from '@open-lms/contracts';
import { failure } from './answers.ts';
import { groupsFor } from './mcp-tools.ts';
import { permissionsNow, send, readJson, whoCalls, personaFailure } from './people.ts';
import { PEOPLE } from './personas.ts';

const settings = new Map<string, McpSettings>();

/** What the server a test runs on allows. No setting of the page can change it. */
export type McpControl = Pick<McpSettings, 'serverEnabled'>;
const servers = new Map<string, McpControl>();

// People in the same organisation share changes within one test run.
function organisationKey(token: string) {
  const [name, run] = token.split('~');
  return PEOPLE[name as keyof typeof PEOPLE].organisationId + '~' + (run ?? '');
}

/** One of a test's control requests: turns assistants on or off on the server. */
export async function controlMcp(req: IncomingMessage, res: ServerResponse, url: URL) {
  servers.set(url.searchParams.get('token') ?? '', (await readJson(req)) as McpControl);
  send(res, { status: 200, body: { status: 'ok' } });
}

/** The settings with what the server allows. It gives no address while it has assistants off. */
function onServer(current: McpSettings, token: string): McpSettings {
  const { serverEnabled } = servers.get(token) ?? current;
  return { ...current, serverEnabled, url: serverEnabled ? current.url : null };
}

/** Every group there is. A setting for the whole organisation does not look at who sets it. */
const GROUPS = groupsFor(['courses.manage', 'people.read', 'progress.read']);

/** What is about other people waits until an admin turns it on, as in the real API. */
const STARTS_OFF: ReadonlySet<string> = new Set(['people', 'progress']);

/** What an organisation starts with, until one of its admins changes it. */
const FIRST: McpSettings = {
  enabled: true,
  chatgpt: true,
  claude: false,
  version: 0,
  serverEnabled: true,
  url: 'https://learn.example.org/mcp',
  groups: GROUPS.map((group) => ({ ...group, on: !STARTS_OFF.has(group.id) })),
};
const settingsNow = (token: string): McpSettings => settings.get(organisationKey(token)) ?? FIRST;

/** What anyone signed in may know to connect an assistant. */
export function answerMcpConnection(req: IncomingMessage, res: ServerResponse) {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  const now = onServer(settingsNow(caller.token), caller.token);
  const on = now.enabled && now.serverEnabled;
  const providers = on ? (['claude', 'chatgpt'] as const).filter((one) => now[one]) : [];
  const enabled = providers.length > 0;
  const body: McpConnection = { enabled, url: enabled ? now.url : null, providers, writes: true };
  send(res, { status: 200, body });
}

/** Groups that a change doesn't name at all stay as they are. */
function changed(current: McpSettings, { groupsOff, ...rest }: UpdateMcpSettings): McpSettings {
  const groups = current.groups?.map((group) =>
    groupsOff ? { ...group, on: !groupsOff.includes(group.id) } : group,
  );
  return { ...current, ...rest, groups, version: current.version + 1 };
}

export async function answerMcp(req: IncomingMessage, res: ServerResponse) {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  const current = settingsNow(caller.token);
  if (!permissionsNow(caller.token).includes('platform.manage')) {
    return send(res, failure('forbidden'));
  }
  if (req.method === 'PATCH') {
    const update = (await readJson(req)) as UpdateMcpSettings;
    if (update.version !== current.version) {
      return send(res, failure('conflict'));
    }
    settings.set(organisationKey(caller.token), changed(current, update));
  }
  send(res, { status: 200, body: onServer(settingsNow(caller.token), caller.token) });
}
