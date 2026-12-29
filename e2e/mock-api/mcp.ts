import type { IncomingMessage, ServerResponse } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import type {
  McpConnection,
  McpGroupTools,
  McpSettings,
  UpdateMcpSettings,
} from '@open-lms/contracts';
import { failure } from './answers.ts';
import { DRAFT_TOOLS, groupsFor, groupsForTeam } from './mcp-tools.ts';
import { permissionsNow, send, readJson, whoCalls, personaFailure } from './people.ts';
import { PEOPLE } from './personas.ts';

const settings = new Map<string, McpSettings>();

/** What the server a test runs on allows. No setting of the page can change it. */
export interface McpControl extends Pick<McpSettings, 'serverEnabled'> {
  /** How long a person's own connection takes to answer. */
  waitMs?: number;
}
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

// These show other people, so they wait for an admin.
const OFF_AT_FIRST = ['people', 'progress'];

/** What an organisation starts with, until one of its admins changes it. */
const FIRST: McpSettings = {
  enabled: true,
  chatgpt: true,
  claude: false,
  write: false,
  version: 0,
  serverEnabled: true,
  serverWrites: true,
  serverEdits: true,
  url: 'https://learn.example.org/mcp',
  groups: GROUPS.map((group) => ({ ...group, on: !OFF_AT_FIRST.includes(group.id) })),
};
const settingsNow = (token: string): McpSettings => settings.get(organisationKey(token)) ?? FIRST;

/** The groups of tools a person has: what they may do everywhere or over a team, and is on. */
function groupsOnFor(token: string, { groups = [], write }: McpSettings): McpGroupTools[] {
  const person = PEOPLE[token.split('~')[0] as keyof typeof PEOPLE];
  const offered =
    'unitRoles' in person
      ? groupsForTeam(person.unitRoles.flatMap(({ permissions }) => permissions))
      : groupsFor(permissionsNow(token));
  return offered
    .filter(({ id }) => groups.some((group) => group.id === id && group.on))
    .map(({ id, tools }) => ({
      id,
      tools: id === 'courses' && write ? [...tools, ...DRAFT_TOOLS] : tools,
    }));
}

/** Whether they can change drafts with one: new drafts alone, and a role without courses, are a no. */
const changesDrafts = ({ write, serverEdits }: McpSettings, groups: McpGroupTools[]): boolean =>
  write === true && serverEdits === true && groups.some(({ id }) => id === 'courses');

/** What anyone signed in may know to connect an assistant. */
export async function answerMcpConnection(req: IncomingMessage, res: ServerResponse) {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  await setTimeout(servers.get(caller.token)?.waitMs ?? 0);
  const now = onServer(settingsNow(caller.token), caller.token);
  const on = now.enabled && now.serverEnabled;
  const providers = on ? (['claude', 'chatgpt'] as const).filter((one) => now[one]) : [];
  const enabled = providers.length > 0;
  const groups = enabled ? groupsOnFor(caller.token, now) : [];
  const url = enabled ? now.url : null;
  const writes = changesDrafts(now, groups);
  const body: McpConnection = { enabled, url, providers, writes, groups };
  send(res, { status: 200, body });
}

/** A group that a change doesn't name stays as it is. */
function changed(current: McpSettings, { groups: named, ...rest }: UpdateMcpSettings): McpSettings {
  const groups = current.groups?.map((group) => ({
    ...group,
    on: named?.find(({ id }) => id === group.id)?.on ?? group.on,
  }));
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
