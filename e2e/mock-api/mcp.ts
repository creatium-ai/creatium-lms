import type { IncomingMessage, ServerResponse } from 'node:http';
import type { McpSettings, UpdateMcpSettings } from '@open-lms/contracts';
import { failure } from './answers.ts';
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

export async function answerMcp(req: IncomingMessage, res: ServerResponse) {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  const key = organisationKey(caller.token);
  const current = settings.get(key) ?? {
    enabled: true,
    chatgpt: true,
    claude: false,
    write: false,
    version: 0,
    serverEnabled: true,
    serverWrites: true,
    url: 'https://learn.example.org/mcp',
  };
  if (!permissionsNow(caller.token).includes('platform.manage')) {
    return send(res, failure('forbidden'));
  }
  if (req.method === 'PATCH') {
    const update = (await readJson(req)) as UpdateMcpSettings;
    if (update.version !== current.version) {
      return send(res, failure('conflict'));
    }
    settings.set(key, { ...current, ...update, version: current.version + 1 });
  }
  send(res, { status: 200, body: onServer(settings.get(key) ?? current, caller.token) });
}
