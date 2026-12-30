import { registerCreatiumCourseRoutes } from './creatium-courses.js';
import {
  AiKeySeen,
  CreatiumCheckBody,
  CreatiumCheckResult,
  CreatiumKeyBody,
  CreatiumSettings,
} from '@open-lms/contracts';
import {
  aiKeyMoved,
  findCreatiumKey,
  removeCreatiumKey,
  saveCreatiumKey,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { keyMoved } from '../modules/ai-provider/input.js';
import { CreatiumError, readCreatium } from '../modules/creatium/call.js';
import { creatiumOwner, creatiumSettings, type Creatium } from '../modules/creatium/settings.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const PATH = '/admin/creatium';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);
// The web app stops waiting for an answer after 8 seconds.
const CHECK_MS = 6000;
type GetDb = () => Database;

function boxOf({ status, box }: Creatium): SecretBox {
  if (status !== 'ready' || !box) {
    throw new ApiError('conflict', 'This install is not set up to use Creatium');
  }
  return box;
}

const REFUSALS = {
  not_allowed: () => refusalOf('not_allowed'),
  not_found: () => new ApiError('not_found', 'There is no Creatium key'),
  moved: keyMoved,
};

function registerKey(api: Api, db: GetDb, creatium: Creatium): void {
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    body: CreatiumKeyBody,
    response: CreatiumSettings,
    errors: ['conflict'],
    handler: async ({ principal, requestId, body }) => {
      const { key, seenChangedAt } = body;
      const { organisationId } = principal;
      const sealed = boxOf(creatium).seal(key, creatiumOwner(organisationId));
      const result = await saveCreatiumKey(db(), actorOf(principal, requestId), policy, {
        key: { ...sealed, lastFour: key.slice(-4) },
        seenChangedAt: seenOf({ savedAt: seenChangedAt }),
      });
      if (result !== 'saved') {
        throw REFUSALS[result]();
      }
      return creatiumSettings(db(), creatium, organisationId);
    },
  });
  // Works whatever the install allows, so a key can always be taken away.
  api.route({
    method: 'delete',
    path: PATH,
    access: ACCESS,
    query: AiKeySeen,
    response: CreatiumSettings,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, query }) => {
      const seen = seenOf({ savedAt: query.seenChangedAt });
      const result = await removeCreatiumKey(db(), actorOf(principal, requestId), policy, seen);
      if (result !== 'done') {
        throw REFUSALS[result]();
      }
      return creatiumSettings(db(), creatium, principal.organisationId);
    },
  });
}

async function savedKey(
  db: Database,
  box: SecretBox,
  organisationId: string,
  seenChangedAt?: string,
): Promise<string> {
  const saved = await findCreatiumKey(db, organisationId);
  if (aiKeyMoved(saved, seenOf({ savedAt: seenChangedAt }))) {
    throw keyMoved();
  }
  const key = saved && box.open(saved, creatiumOwner(organisationId));
  if (key === undefined) {
    const message = 'Give the key';
    throw new ApiError('validation_failed', message, [{ path: 'body.key', message }]);
  }
  return key;
}

async function resultOf(call: Promise<unknown>, log: Log): Promise<CreatiumCheckResult> {
  try {
    await call;
    return { result: 'ok' };
  } catch (err) {
    if (!(err instanceof CreatiumError)) {
      throw err;
    }
    const { reason, status } = err;
    log({ level: 'info', msg: 'creatium check failed', reason, status });
    return { result: reason };
  }
}

/** Asks Creatium whose key it is, which makes nothing and costs nothing. */
function registerCheck(api: Api, db: GetDb, creatium: Creatium): void {
  api.route({
    method: 'post',
    path: `${PATH}/check`,
    access: ACCESS,
    body: CreatiumCheckBody,
    response: CreatiumCheckResult,
    errors: ['conflict'],
    handler: async ({ principal, body, log }) => {
      const box = boxOf(creatium);
      const key =
        body.key ?? (await savedKey(db(), box, principal.organisationId, body.seenChangedAt));
      const { address, fetch } = creatium;
      return resultOf(readCreatium('/auth/me', { address, key, timeoutMs: CHECK_MS, fetch }), log);
    },
  });
}

/** The organisation's Creatium key, which is taken in and never given out. */
export function registerCreatiumRoutes(
  api: Api,
  db: GetDb,
  creatium: Creatium,
  /** This server can play the packages that courses arrive as. */
  playable: boolean,
): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: CreatiumSettings,
    handler: ({ principal }) => creatiumSettings(db(), creatium, principal.organisationId),
  });
  registerKey(api, db, creatium);
  registerCheck(api, db, creatium);
  registerCreatiumCourseRoutes(api, db, creatium, playable);
}
