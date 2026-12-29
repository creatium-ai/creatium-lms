// The sign-in settings routes of the mock API: group to role mappings and sync tokens, with the
// same paths, permissions and statuses as the real ones. Each access token has its own copy.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { GroupRoleMapping, Permission } from '@open-lms/contracts';
import { failure, withId, type Answer } from './answers.ts';
import { countUses, unitNameNow } from './org-tree.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { seedSignIn, type SignInState } from './sign-in-data.ts';
import {
  addMapping,
  changeMapping,
  issueToken,
  listMappings,
  listTokens,
  removeMapping,
  revokeToken,
} from './sign-in-rules.ts';

/**
 * What a test can do to one token's settings: `clear` starts it with nothing listed, and `role` is
 * another admin giving a group another role.
 */
export type SignInControl =
  { op: 'clear' } | { op: 'role'; groupPath: string; role: GroupRoleMapping['role'] };

interface Call {
  state: SignInState;
  unitName: (id: string) => string | undefined;
  body: unknown;
  query: URLSearchParams;
  now: string;
}
interface Route {
  method: string;
  pattern: RegExp;
  access: Permission;
  run: (call: Call, parts: string[]) => Answer;
}

const MAPPINGS = /^\/admin\/group-role-mappings$/;
const ONE_MAPPING = /^\/admin\/group-role-mappings\/([^/]+)$/;
const TOKENS = /^\/admin\/scim\/tokens$/;
const ONE_TOKEN = /^\/admin\/scim\/tokens\/([^/]+)$/;
const ROLES: Permission = 'roles.manage';
const PLATFORM: Permission = 'platform.manage';
const CONTROL_PATH = '/__sign-in/control';
const WITH_BODY = new Set(['POST', 'PATCH']);
const states = new Map<string, SignInState>();

const ROUTES: Route[] = [
  {
    method: 'GET',
    pattern: MAPPINGS,
    access: ROLES,
    run: ({ state, unitName }) => listMappings(state, unitName),
  },
  {
    method: 'POST',
    pattern: MAPPINGS,
    access: ROLES,
    run: ({ state, body, now }) => addMapping(state, body, now),
  },
  {
    method: 'PATCH',
    pattern: ONE_MAPPING,
    access: ROLES,
    run: ({ state, body }, parts) => withId(parts, (id) => changeMapping(state, id, body)),
  },
  {
    method: 'DELETE',
    pattern: ONE_MAPPING,
    access: ROLES,
    run: ({ state, query }, parts) => withId(parts, (id) => removeMapping(state, id, query)),
  },
  { method: 'GET', pattern: TOKENS, access: PLATFORM, run: ({ state }) => listTokens(state) },
  {
    method: 'POST',
    pattern: TOKENS,
    access: PLATFORM,
    run: ({ state, body, now }) => issueToken(state, body, now),
  },
  {
    method: 'DELETE',
    pattern: ONE_TOKEN,
    access: PLATFORM,
    run: ({ state, now }, parts) => withId(parts, (id) => revokeToken(state, id, now)),
  },
];

function stateFor(token: string): SignInState {
  const state = states.get(token) ?? seedSignIn();
  states.set(token, state);
  return state;
}

countUses(
  'mappings',
  (token, unitId) =>
    stateFor(token).mappings.filter(({ orgUnitId }) => orgUnitId === unitId).length,
);

async function bodyOf(req: IncomingMessage): Promise<unknown | undefined> {
  try {
    return WITH_BODY.has(req.method ?? '') ? await readJson(req) : {};
  } catch {
    return undefined;
  }
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  for (const route of ROUTES) {
    const parts = route.method === req.method ? route.pattern.exec(url.pathname) : null;
    if (!parts) {
      continue;
    }
    if (!permissionsNow(caller.token).includes(route.access)) {
      return failure('forbidden');
    }
    const body = await bodyOf(req);
    const { searchParams: query } = url;
    const call = {
      state: stateFor(caller.token),
      unitName: (id: string) => unitNameNow(caller.token, id),
      body,
      query,
      now: new Date().toISOString(),
    };
    return body === undefined ? failure('bad_json') : route.run(call, parts.slice(1));
  }
  return failure('not_found');
}

const DONE: Answer = { status: 200, body: { status: 'ok' } };

async function control(req: IncomingMessage, url: URL): Promise<Answer> {
  const command = (await readJson(req)) as SignInControl;
  const token = url.searchParams.get('token') ?? '';
  if (command.op === 'clear') {
    states.set(token, { mappings: [], tokens: [] });
    return DONE;
  }
  const mapping = stateFor(token).mappings.find(({ groupPath }) => groupPath === command.groupPath);
  if (!mapping) {
    return failure('not_found');
  }
  mapping.role = command.role;
  return DONE;
}

export const isSignInPath = (pathname: string): boolean =>
  /^\/admin\/(?:group-role-mappings|scim\/tokens)(?:\/|$)/.test(pathname) ||
  pathname === CONTROL_PATH;

/** Answers one sign-in settings request, or one of a test's control requests. */
export async function answerSignIn(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, url.pathname === CONTROL_PATH ? await control(req, url) : await answer(req, url));
}
