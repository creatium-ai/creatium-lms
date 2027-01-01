import {
  AiKeySeen,
  AiProviderBody,
  AiProviderParams,
  AiProviderSettings,
} from '@open-lms/contracts';
import { chooseAiProvider, removeAiProvider, saveAiProvider, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { settingsOf } from '../modules/ai-provider/describe.js';
import { boxOf, endpointFor, keyMoved, keyNeeded } from '../modules/ai-provider/input.js';
import { ownerOf, type AiProviders } from '../modules/ai-provider/settings.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { registerAiProviderCheck } from './ai-provider-check.js';
import { registerLessonExplanations } from './lesson-explanations.js';

const PATH = '/admin/ai-provider';
const ONE = `${PATH}/:provider` as const;
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
type GetDb = () => Database;

const REFUSALS = {
  not_allowed: () => refusalOf('not_allowed'),
  not_found: () => new ApiError('not_found', 'There is no key for this provider'),
  key_needed: keyNeeded,
  moved: keyMoved,
};

function registerSave(api: Api, db: GetDb, ai: AiProviders): void {
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params: AiProviderParams,
    body: AiProviderBody,
    response: AiProviderSettings,
    errors: ['conflict'],
    handler: async ({ principal, requestId, params: { provider }, body }) => {
      const box = boxOf(ai);
      const { organisationId } = principal;
      const { key, model, seenChangedAt } = body;
      const endpoint = endpointFor(provider, body);
      const owner = ownerOf({ organisationId, provider, endpoint });
      const result = await saveAiProvider(db(), actorOf(principal, requestId), policy, {
        provider,
        model,
        endpoint,
        seenChangedAt: seenOf({ savedAt: seenChangedAt }),
        ...(key && { key: { ...box.seal(key, owner), lastFour: key.slice(-4) } }),
      });
      if (result !== 'saved') {
        throw REFUSALS[result]();
      }
      return settingsOf(db(), ai, organisationId);
    },
  });
}

function registerUse(api: Api, db: GetDb, ai: AiProviders): void {
  api.route({
    method: 'post',
    path: `${ONE}/use`,
    access: ACCESS,
    params: AiProviderParams,
    response: AiProviderSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { provider } }) => {
      boxOf(ai);
      const actor = actorOf(principal, requestId);
      const result = await chooseAiProvider(db(), actor, policy, provider);
      if (result !== 'done') {
        throw REFUSALS[result]();
      }
      return settingsOf(db(), ai, principal.organisationId);
    },
  });
}

/** Removing a key works whatever the install allows, so one can always be taken away. */
function registerRemove(api: Api, db: GetDb, ai: AiProviders): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: AiProviderParams,
    query: AiKeySeen,
    response: AiProviderSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { provider }, query }) => {
      const actor = actorOf(principal, requestId);
      const seen = seenOf({ savedAt: query.seenChangedAt });
      const result = await removeAiProvider(db(), actor, policy, provider, seen);
      if (result !== 'done') {
        throw REFUSALS[result]();
      }
      return settingsOf(db(), ai, principal.organisationId);
    },
  });
}

/** The AI provider an organisation uses, and its key, which is taken in and never given out. */
export function registerAiProviderRoutes(api: Api, db: GetDb, ai: AiProviders): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: AiProviderSettings,
    handler: ({ principal }) => settingsOf(db(), ai, principal.organisationId),
  });
  registerSave(api, db, ai);
  registerUse(api, db, ai);
  registerRemove(api, db, ai);
  registerAiProviderCheck(api, db, ai);
  registerLessonExplanations(api, db, ai);
}
