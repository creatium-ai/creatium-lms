import { browser, browserPath, picker, pickerPath } from './tool-picker.ts';
// The outside tools routes of the mock API, with the same paths, permission and statuses as the
// real ones. Each access token has its own tools. It calls no address.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddLtiToolBody, LtiTool, LtiToolChange, LtiToolInput } from '@open-lms/contracts';
import { delist, isAddonsPath, lessonAddonsOf, onAddons } from './lti-addons.ts';
import { failure, withId, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { movedFields } from './lti-tool-seen.ts';
import { madeOnce } from './made-once.ts';

const PLATFORM = {
  issuer: 'https://learn.example.org',
  authenticationUrl: 'https://learn.example.org/lti/auth',
  tokenUrl: 'https://learn.example.org/lti/token',
  jwksUrl: 'https://learn.example.org/lti/jwks',
};
/** A course opens this one, so it cannot be removed. */
const USED_TOOL_ID = '3f0a6f52-8a43-4c1c-9d0f-5d8c1b0f7a11';
const CHOICES_PATH = '/lti-tools';
const LESSONS_PATH = '/lesson-addons';
const TOOL_PATH = /^\/admin\/lti\/tools(?:\/([^/]+))?(\/test)?$/;

const CONTROL_PATH = '/__lti-tools/control';

const TOOL_LINK = 'https://coach.example.org/lti/launch';
/** Without an address of its own the real API fills in the tool's. */
export const withAddress = <T extends { url?: string }>(content: T): T & { url: string } => ({
  ...content,
  url: content.url || TOOL_LINK,
});

/** How the mock install stands for one token (see helpers/outside-tools-api.ts). */
export type LtiToolsControl = 'off' | 'names_nobody' | 'no_tools' | 'takes_addons';

const states = new Map<string, LtiTool[]>();
const installs = new Map<string, LtiToolsControl>();

function made(input: LtiToolInput, id: string = crypto.randomUUID()): LtiTool {
  const now = new Date().toISOString();
  const { key } = input;
  return {
    ...input,
    roster: input.roster ?? 'off',
    id,
    // As the real one does, this gives back the parts of a pasted key and not its text.
    key: key.kind === 'jwks_url' ? key : { kind: key.kind, key: { kty: 'RSA' } },
    platform: { ...PLATFORM, clientId: crypto.randomUUID(), deploymentId: crypto.randomUUID() },
    createdAt: now,
    updatedAt: now,
  };
}

const seed = (): LtiTool[] => [
  made(
    {
      name: 'Practice coach',
      deepLinkUrl: 'https://coach.example.org/list',
      loginUrl: 'https://coach.example.org/lti/login',
      redirectUris: ['https://coach.example.org/lti/launch'],
      targetLinkUri: TOOL_LINK,
      key: { kind: 'jwks_url', url: 'https://coach.example.org/lti/jwks' },
      custom: {},
      allowedFields: ['name'],
    },
    USED_TOOL_ID,
  ),
];

function toolsOf(token: string): LtiTool[] {
  const tools = states.get(token) ?? seed();
  states.set(token, tools);
  return tools;
}

/** Whether this token's install opens no tools now. */
export const toolsAreOff = (token: string): boolean => installs.get(token) === 'off';

export const hasTool = (token: string, toolId: string): boolean =>
  toolsOf(token).some(({ id }) => id === toolId);

const isPlain = ({ loginUrl, targetLinkUri }: LtiToolChange): boolean =>
  [loginUrl, targetLinkUri].some((url) => url?.startsWith('http:'));
const plainRefused = (): Answer =>
  failure('validation_failed', [{ path: 'loginUrl', message: 'Use an https address' }]);

function onList(
  tools: LtiTool[],
  method: string,
  { addKey, ...body }: AddLtiToolBody,
  install: LtiToolsControl | undefined,
): Answer {
  if (method === 'GET') {
    const sharesPersonData = install !== 'names_nobody';
    const takesAddons = install === 'takes_addons' || undefined;
    return { status: 200, body: { items: tools, sharesPersonData, takesAddons } };
  }
  if (isPlain(body)) {
    return plainRefused();
  }
  const tool = madeOnce(tools, addKey, () => {
    const added = made(body);
    tools.push(added);
    return added;
  });
  return { status: 201, body: tool };
}

function onOne(tools: LtiTool[], tool: LtiTool, method: string, body: LtiToolChange): Answer {
  if (method === 'DELETE') {
    if (tool.id === USED_TOOL_ID) {
      return failure('conflict');
    }
    tools.splice(tools.indexOf(tool), 1);
    return { status: 204, body: undefined };
  }
  if (isPlain(body)) {
    return plainRefused();
  }
  const { key: _key, was, ...rest } = body;
  const moved = movedFields(tool, rest, was);
  if (moved.length > 0) {
    return failure('conflict', moved);
  }
  Object.assign(tool, rest);
  return { status: 200, body: tool };
}

/** The tools a course author can choose from: only their names. */
function choices(token: string): Answer {
  if (!permissionsNow(token).includes('courses.manage')) {
    return failure('forbidden');
  }
  // Only the tool that is there from the start has sent results.
  const items = toolsOf(token).map(({ id, name, deepLinkUrl }) => ({
    canChoose: Boolean(deepLinkUrl),
    id,
    name,
    hasResults: id === USED_TOOL_ID,
  }));
  return { status: 200, body: { items, isOff: toolsAreOff(token) } };
}

const lessons = (token: string): Answer =>
  permissionsNow(token).includes('courses.manage')
    ? { status: 200, body: lessonAddonsOf(toolsOf(token)) }
    : failure('forbidden');

async function answerAdmin(
  req: IncomingMessage,
  url: URL,
  token: string,
  install: LtiToolsControl | undefined,
): Promise<Answer> {
  const [, id, test] = TOOL_PATH.exec(url.pathname) ?? [];
  const method = req.method ?? 'GET';
  const hasBody = method === 'PATCH' || method === 'PUT' || (method === 'POST' && !test);
  const body = hasBody ? await readJson(req) : {};
  const tools = toolsOf(token);
  if (isAddonsPath(url.pathname)) {
    return install === 'takes_addons'
      ? onAddons(url.pathname, body, tools, made)
      : failure('not_found');
  }
  if (id === undefined) {
    return onList(tools, method, body as AddLtiToolBody, install);
  }
  return withId([id], (toolId) => {
    const tool = tools.find((one) => one.id === toolId);
    if (!tool) {
      return failure('not_found');
    }
    return test
      ? { status: 200, body: { login: 'answers', key: 'usable' } }
      : onOne(tools, tool, method, body as LtiToolChange);
  });
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (pickerPath(url.pathname)) {
    return picker(req, url, caller.token, toolsOf(caller.token));
  }
  if (url.pathname === CHOICES_PATH) {
    return choices(caller.token);
  }
  if (url.pathname === LESSONS_PATH) {
    return lessons(caller.token);
  }
  if (!permissionsNow(caller.token).includes('platform.manage')) {
    return failure('forbidden');
  }
  const install = installs.get(caller.token);
  return install === 'off'
    ? failure('lti_unavailable')
    : answerAdmin(req, url, caller.token, install);
}

export const isLtiToolsPath = (pathname: string): boolean =>
  pickerPath(pathname) ||
  pathname === CHOICES_PATH ||
  pathname === LESSONS_PATH ||
  pathname === CONTROL_PATH ||
  isAddonsPath(pathname) ||
  TOOL_PATH.test(pathname);

export async function answerLtiTools(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (browserPath(url.pathname)) {
    return browser(req, res, url);
  }
  if (url.pathname === CONTROL_PATH) {
    const body = (await readJson(req)) as { install: LtiToolsControl } | { delist: string };
    const token = url.searchParams.get('token') ?? '';
    if ('delist' in body) {
      delist(toolsOf(token), body.delist);
      return send(res, { status: 200, body: { status: 'ok' } });
    }
    const { install } = body;
    installs.set(token, install);
    if (install === 'no_tools') {
      states.set(token, []);
    }
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, await answer(req, url));
}
