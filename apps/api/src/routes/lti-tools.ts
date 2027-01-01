import { z } from 'zod';
import {
  LtiPlatformKey,
  LtiPlatformKeyList,
  LtiTool,
  LtiToolChange,
  AddLtiToolBody,
  LtiToolList,
  LtiToolParams,
} from '@open-lms/contracts';
import {
  addonsOf,
  changeLtiTool,
  createLtiTool,
  findLtiTool,
  listLtiTools,
  publishedPlatformKeys,
  removeLtiTool,
  rotatePlatformKey,
  type Database,
  type LtiToolValues,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { companiesSignUp } from '../my-lms/settings.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { registerLtiToolChoices } from './lti-tool-choices.js';
import { registerLtiToolCheck } from './lti-tool-check.js';
import { forbidden, noSuchTool, whyNotChanged } from './lti-tool-refusals.js';
import { toLtiTool, toPlatformKey, toToolValues } from './lti-tool-shapes.js';
import { toolInUse } from './lti-tool-use.js';

const PATH = '/admin/lti/tools';
const ONE = `${PATH}/:toolId`;
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
const notNow = () =>
  new ApiError(
    'forbidden',
    'All companies here use this key. It can be changed only while the operator changes the LTI key.',
  );
/**
 * The key belongs to the whole install. Where companies sign themselves up, an admin of one may
 * change it only in the operator's own time for that: while the old encryption key is still set.
 */
const mayRotate = ({ settings }: LtiContext): boolean =>
  !companiesSignUp(process.env) || settings.keyEncryptionKeys.previous !== undefined;

function registerCreate(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: AddLtiToolBody,
    response: LtiTool,
    status: 201,
    errors: ['conflict', 'lti_unavailable'],
    handler: async ({ principal, requestId, body }) => {
      const { settings } = lti();
      const { addKey, ...sent } = body;
      const values = (await toToolValues(sent, settings)) as LtiToolValues;
      const actor = actorOf(principal, requestId);
      const tool = await createLtiTool(db(), actor, policy, { ...values, addKey });
      if (tool === 'removed') {
        throw new ApiError('conflict', 'The tool that was added with this key has been removed');
      }
      if (!tool) {
        throw forbidden();
      }
      return toLtiTool(tool, settings);
    },
  });
}

function registerList(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: LtiToolList,
    errors: ['lti_unavailable'],
    handler: async ({ principal }) => {
      const { settings, installMode, addonHosts } = lti();
      const { organisationId } = principal;
      const tools = await listLtiTools(db(), organisationId);
      const addons = new Map(
        (await addonsOf(db(), organisationId, addonHosts)).map((one) => [one.toolId, one]),
      );
      return {
        items: tools.map((tool) => toLtiTool(tool, settings, addons.get(tool.id))),
        sharesPersonData: installMode === 'connected',
        ...(addonHosts.length > 0 && { takesAddons: true as const }),
      };
    },
  });
}

const REMOVAL_REFUSED = { not_allowed: forbidden, not_found: noSuchTool };

function registerReadAndChange(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: ONE,
    access: ACCESS,
    params: LtiToolParams,
    response: LtiTool,
    errors: ['not_found', 'lti_unavailable'],
    handler: async ({ principal, params }) => {
      const { settings } = lti();
      const tool = await findLtiTool(db(), principal.organisationId, params.toolId);
      if (!tool) {
        throw noSuchTool();
      }
      return toLtiTool(tool, settings);
    },
  });
  api.route({
    method: 'patch',
    path: ONE,
    access: ACCESS,
    params: LtiToolParams,
    body: LtiToolChange,
    response: LtiTool,
    errors: ['not_found', 'conflict', 'lti_unavailable'],
    handler: async ({ principal, requestId, params, body: { was, ...body } }) => {
      const { settings } = lti();
      const changes = await toToolValues(body, settings);
      const actor = actorOf(principal, requestId);
      const result = await changeLtiTool(db(), actor, policy, params.toolId, { ...changes, was });
      if (result.status !== 'changed') {
        throw whyNotChanged(result);
      }
      return toLtiTool(result.tool, settings);
    },
  });
}

function registerRemove(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params: LtiToolParams,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict', 'lti_unavailable'],
    handler: async ({ principal, requestId, params }) => {
      lti();
      const result = await removeLtiTool(
        db(),
        actorOf(principal, requestId),
        policy,
        params.toolId,
      );
      if (typeof result !== 'string') {
        throw toolInUse(result);
      }
      if (result !== 'removed') {
        throw REMOVAL_REFUSED[result]();
      }
      return null;
    },
  });
}

function registerKeys(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: '/admin/lti/keys',
    access: ACCESS,
    response: LtiPlatformKeyList,
    errors: ['lti_unavailable'],
    handler: async () => {
      lti();
      return { items: (await publishedPlatformKeys(db())).map(toPlatformKey) };
    },
  });
  /** A new key, published now and signing in ten minutes; the current one stays published. */
  api.route({
    method: 'post',
    path: '/admin/lti/keys/rotate',
    access: ACCESS,
    response: LtiPlatformKey,
    status: 201,
    errors: ['lti_unavailable'],
    handler: async ({ principal, requestId }) => {
      const ctx = lti();
      if (!mayRotate(ctx)) {
        throw notNow();
      }
      await ctx.keys.signingKey();
      const actor = actorOf(principal, requestId);
      const key = await rotatePlatformKey(db(), actor, policy, await ctx.keys.newKey());
      if (!key) {
        throw forbidden();
      }
      return toPlatformKey(key);
    },
  });
}

export function registerLtiToolRoutes(api: Api, db: () => Database, lti: () => LtiContext): void {
  registerCreate(api, db, lti);
  registerList(api, db, lti);
  registerLtiToolChoices(api, db, lti);
  registerReadAndChange(api, db, lti);
  registerRemove(api, db, lti);
  registerLtiToolCheck(api, db, lti);
  registerKeys(api, db, lti);
}
