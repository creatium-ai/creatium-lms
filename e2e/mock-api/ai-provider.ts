// The AI provider routes of the mock API: the same paths, permission and shapes as the real one
// (apps/api/src/routes/ai-provider.ts). It calls no provider. Each token has its own settings.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AI_PROVIDERS,
  AiProviderBody,
  AiProviderParams,
  type AiProviderId,
  type AiProviderSettings,
  type AiProviderState,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

/** A key that ends in this is refused when it is checked. */
export const REFUSED_ENDING = '0000';

/** What a test can set for one token (see helpers/ai-provider-api.ts). */
export type AiProviderControl =
  | Pick<AiProviderSettings, 'status'>
  /** Another admin saves this. */
  | { provider: AiProviderId; body: AiProviderBody };

const PATTERN = /^\/admin\/ai-provider(?:\/([^/]+)(?:\/(use|check))?)?$/;
const PICTURES_PATH = '/admin/course-picture-settings';
const EXPLANATIONS_PATH = '/admin/lesson-explanations';
const PER_DAY = 50;
const CONTROL_PATH = '/__ai-provider/control';
const MODELS: Record<AiProviderId, string> = {
  openai: 'gpt-6.2-sol',
  anthropic: 'claude-opus-5-6',
  google: 'gemini-3.8-flash',
  azure_openai: '',
};
const states = new Map<string, AiProviderSettings>();
/** The tokens that want a picture for each new course. */
const wanting = new Set<string>();

/** The tokens whose learners may have a lesson explained. */
const explaining = new Set<string>();

const empty = (provider: AiProviderId): AiProviderState => ({
  provider,
  model: MODELS[provider],
  endpoint: null,
  key: null,
});

function stateFor(token: string): AiProviderSettings {
  const state = states.get(token) ?? {
    status: 'ready',
    inUse: null,
    providers: AI_PROVIDERS.map(empty),
  };
  states.set(token, state);
  return state;
}

const ok = (body: unknown): Answer => ({ status: 200, body });

/** Whether a picture can be made: with an OpenAI key, also when another provider is in use. */
export const hasOpenAiKey = (token: string): boolean =>
  stateFor(token).providers.some(({ provider, key }) => provider === 'openai' && key !== null);

export const wantsPictures = (token: string): boolean => wanting.has(token) && hasOpenAiKey(token);

async function answerPictures(req: IncomingMessage, token: string): Promise<Answer> {
  if (req.method === 'PUT') {
    const { forNewCourses } = (await readJson(req)) as { forNewCourses: boolean };
    wanting[forNewCourses ? 'add' : 'delete'](token);
  }
  const forNewCourses = wanting.has(token);
  return ok({ forNewCourses, available: hasOpenAiKey(token), perDay: PER_DAY });
}

async function answerExplanations(req: IncomingMessage, token: string): Promise<Answer> {
  if (req.method === 'PUT') {
    const { forLearners } = (await readJson(req)) as { forLearners: boolean };
    explaining[forLearners ? 'add' : 'delete'](token);
  }
  return ok({ forLearners: explaining.has(token), available: stateFor(token).inUse !== null });
}

type AnswerSwitch = (req: IncomingMessage, token: string) => Promise<Answer>;
const SWITCHES: Partial<Record<string, AnswerSwitch>> = {
  [PICTURES_PATH]: answerPictures,
  [EXPLANATIONS_PATH]: answerExplanations,
};

const wrong = (field: string): Answer =>
  failure('validation_failed', [{ path: `body.${field}`, message: 'mock: bad field' }]);

function put(settings: AiProviderSettings, next: AiProviderState): Answer {
  settings.providers = settings.providers.map((state) =>
    state.provider === next.provider ? next : state,
  );
  return ok(settings);
}

/** The end of the key a request uses. A saved key only goes to the address it was saved with. */
function endingOf(now: AiProviderState, { key, endpoint }: AiProviderBody): string | undefined {
  return key?.slice(-4) ?? ((endpoint ?? null) === now.endpoint ? now.key?.lastFour : undefined);
}

function save(settings: AiProviderSettings, now: AiProviderState, body: AiProviderBody): Answer {
  const lastFour = endingOf(now, body);
  if (lastFour === undefined) {
    return wrong('key');
  }
  settings.inUse ??= now.provider;
  return put(settings, {
    provider: now.provider,
    model: body.model,
    endpoint: body.endpoint ?? null,
    key: {
      lastFour,
      changedAt: new Date().toISOString(),
      changedBy: 'Asha Rao',
      unreadable: false,
    },
  });
}

function withBody(
  settings: AiProviderSettings,
  now: AiProviderState,
  raw: unknown,
  checks: boolean,
): Answer {
  if (settings.status !== 'ready') {
    return failure('conflict');
  }
  const body = AiProviderBody.safeParse(raw);
  if (!body.success) {
    return wrong(String(body.error.issues[0]?.path[0] ?? ''));
  }
  if (isMoved(now, body.data.seenChangedAt)) {
    return moved();
  }
  if (!checks) {
    return save(settings, now, body.data);
  }
  const lastFour = endingOf(now, body.data);
  if (lastFour === undefined) {
    return wrong('key');
  }
  return ok({ result: lastFour === REFUSED_ENDING ? 'key_refused' : 'ok' });
}

const isMoved = ({ key }: AiProviderState, seen: string | null | undefined): boolean =>
  typeof seen === 'string' && seen !== (key?.changedAt ?? 'none');
const moved = (): Answer =>
  failure('conflict', [{ path: 'seenChangedAt', message: 'mock: changed at another time' }]);

type KeyChange = (settings: AiProviderSettings, provider: AiProviderId) => Answer;

/** The real API has nothing to remove or to use either when there is no key. */
const withKey = (settings: AiProviderSettings, now: AiProviderState, change: KeyChange): Answer =>
  now.key ? change(settings, now.provider) : failure('not_found');

function use(settings: AiProviderSettings, provider: AiProviderId): Answer {
  settings.inUse = provider;
  return ok(settings);
}

function remove(settings: AiProviderSettings, provider: AiProviderId): Answer {
  if (settings.inUse === provider) {
    settings.inUse = null;
  }
  return put(settings, empty(provider));
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('platform.manage')) {
    return failure('forbidden');
  }
  const answerSwitch = SWITCHES[url.pathname];
  if (answerSwitch) {
    return answerSwitch(req, caller.token);
  }
  const settings = stateFor(caller.token);
  const [, id, action] = PATTERN.exec(url.pathname) ?? [];
  if (id === undefined) {
    return ok(settings);
  }
  const params = AiProviderParams.safeParse({ provider: id });
  const now = settings.providers.find(({ provider }) => provider === params.data?.provider);
  if (!now) {
    return failure('not_found');
  }
  if (req.method === 'DELETE') {
    const isOld = isMoved(now, url.searchParams.get('seenChangedAt'));
    return withKey(settings, now, isOld ? moved : remove);
  }
  if (action === 'use') {
    return withKey(settings, now, use);
  }
  return withBody(settings, now, await readJson(req), action === 'check');
}

function control(settings: AiProviderSettings, command: AiProviderControl): void {
  if ('status' in command) {
    settings.status = command.status;
    return;
  }
  const now = settings.providers.find(({ provider }) => provider === command.provider);
  save(settings, now ?? empty(command.provider), command.body);
}

export const isAiProviderPath = (pathname: string): boolean =>
  PATTERN.test(pathname) || [CONTROL_PATH, PICTURES_PATH, EXPLANATIONS_PATH].includes(pathname);

/** Answers one call about the providers, or one of a test's control requests. */
export async function answerAiProvider(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const settings = stateFor(url.searchParams.get('token') ?? '');
    control(settings, (await readJson(req)) as AiProviderControl);
    return send(res, ok({ status: 'ok' }));
  }
  send(res, await answer(req, url));
}
