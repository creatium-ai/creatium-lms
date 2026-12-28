import { z } from 'zod';
import { ConnectorError } from '@open-lms/connectors';
import {
  COACHES_NOTICE,
  ConnectorList,
  ConnectorSignIn,
  ConnectorSignInQuery,
  FinishedSignIn,
  FinishSignInBody,
} from '@open-lms/contracts';
import {
  finishSignIn,
  listApps,
  listConnections,
  removeConnection,
  requestSync,
  saveOwnConnection,
  type Database,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { coachSourcesOf } from '../modules/connectors/coach-use.js';
import {
  beginSignIn,
  forgetToken,
  personalProvider,
  resumeSignIn,
  type Finished,
} from '../modules/connectors/personal.js';
import { type Connectors } from '../modules/connectors/settings.js';
import { stateOf } from '../modules/connectors/state.js';
import { actorOf } from '../people/answer.js';
import { registerCoachUse } from './coaches-may-use.js';
import {
  forbidden,
  notConnected,
  notOffered,
  ONE,
  OWN,
  params,
  PATH,
  personOf,
  refused,
} from './my-connector-parts.js';

async function tokenOf({ provider: { name }, token }: Finished): Promise<string> {
  try {
    return await token();
  } catch (err) {
    if (!(err instanceof ConnectorError)) {
      throw err;
    }
    const answers = {
      key_refused: () => refused(`${name} did not finish the sign-in. Connect again`),
      missing_access: () => refused(`${name} was not allowed. Connect again and allow it`),
      app_refused: () =>
        new ApiError('conflict', `${name} is not set up correctly. Tell your admin`),
      unavailable: () =>
        new ApiError('provider_unavailable', `${name} did not answer. Try again later`),
    };
    throw answers[err.reason]();
  }
}

function registerSignIn(api: Api, db: () => Database, connectors: Connectors): void {
  api.route({
    method: 'post',
    path: `${ONE}/sign-in`,
    access: 'signed-in',
    params,
    query: ConnectorSignInQuery,
    response: ConnectorSignIn,
    errors: ['not_found'],
    handler: async ({ principal, params: { provider: id }, query }) => {
      const provider = personalProvider(connectors, id);
      // A page from before the line, or with an older one, connects all the same, without a yes.
      const coachesMayUse = query.coachesNotice === COACHES_NOTICE;
      const url =
        provider &&
        (await beginSignIn(db(), connectors, personOf(principal), { provider, coachesMayUse }));
      if (!url) {
        throw notOffered();
      }
      return { url };
    },
  });
}

function saveRefusal(result: Exclude<Awaited<ReturnType<typeof saveOwnConnection>>, 'saved'>) {
  if (result === 'revoking') {
    return refused('Your previous connection is still being removed. Try connecting again shortly');
  }
  if (result === 'invalidated') {
    return refused('This sign-in is no longer valid. Connect again');
  }
  return result === 'no_app' ? notOffered() : forbidden();
}

function registerFinish(api: Api, db: () => Database, connectors: Connectors): void {
  /** Called by the return page, signed in as the person who left. */
  api.route({
    method: 'post',
    path: `${PATH}/finish`,
    access: 'signed-in',
    body: FinishSignInBody,
    response: FinishedSignIn,
    errors: ['forbidden', 'not_found', 'conflict', 'provider_unavailable'],
    handler: async ({ principal, requestId, body }) => {
      const person = personOf(principal);
      const finished = await resumeSignIn(db(), connectors, person, body);
      if (!finished) {
        throw refused('This sign-in is no longer valid. Connect again');
      }
      try {
        const { id, name } = finished.provider;
        const token = await tokenOf(finished);
        const sealed = connectors.box.seal(token, { ...person, provider: id });
        const actor = actorOf(principal, requestId);
        const { readyMadeClientId, coachesMayUse, beganAt: at } = finished;
        const agreed = coachesMayUse ? { to: coachSourcesOf(connectors, id), at } : undefined;
        const connection = { provider: id, ...sealed, agreed, readyMadeClientId };
        const result = await saveOwnConnection(db(), actor, OWN, connection, finished.finishId);
        if (result !== 'saved') {
          throw saveRefusal(result);
        }
        return { provider: id, name };
      } catch (err) {
        // A later sign-in can already own this row. Cleanup only our marker.
        await finishSignIn(db(), person, finished.finishId).catch(() => undefined);
        throw err;
      }
    },
  });
}

function registerDisconnect(api: Api, db: () => Database, connectors: Connectors): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: 'signed-in',
    params,
    response: z.null(),
    status: 204,
    errors: ['forbidden', 'not_found'],
    handler: async ({ principal, requestId, params: { provider: id }, log }) => {
      const actor = actorOf(principal, requestId);
      const leaving = { provider: id, own: true, sources: coachSourcesOf(connectors, id) };
      const result = await removeConnection(db(), actor, OWN, leaving);
      if ('refused' in result) {
        throw result.refused === 'not_allowed' ? forbidden() : notConnected();
      }
      const owner = { ...personOf(principal), provider: id };
      const token = connectors.box.open(result.removed, owner);
      const { readyMadeClientId } = result.removed;
      const revoked = await forgetToken(db(), connectors, { ...owner, readyMadeClientId }, token);
      log({ level: 'info', msg: 'own connector disconnected', provider: id, revoked });
      return null;
    },
  });
}

function registerList(api: Api, db: () => Database, { personal }: Connectors): void {
  /** The providers the organisation set up, and how the caller's own connection is doing. */
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    response: ConnectorList,
    handler: async ({ principal }) => {
      const apps = await listApps(db(), principal.organisationId);
      const held = await listConnections(db(), personOf(principal));
      const items = (personal?.providers ?? []).flatMap((provider) => {
        const app = apps.find((one) => one.provider === provider.id);
        const connection = held.find((one) => one.provider === provider.id);
        const works = app && (app.clientId !== null || personal?.readyMade?.has(provider.id));
        if (works) {
          return [stateOf(provider, connection)];
        }
        // Their account stays in the list, so that they see why it stopped and can disconnect it.
        return connection ? [stateOf(provider, { ...connection, problem: 'app_refused' })] : [];
      });
      return { items };
    },
  });
}

/** A person's own accounts. Every route acts on the caller only, and needs no role. */
export function registerMyConnectorRoutes(
  api: Api,
  db: () => Database,
  connectors: Connectors,
): void {
  registerList(api, db, connectors);
  registerSignIn(api, db, connectors);
  registerFinish(api, db, connectors);
  registerDisconnect(api, db, connectors);
  registerCoachUse(api, db, connectors);
  api.route({
    method: 'post',
    path: `${ONE}/sync`,
    access: 'signed-in',
    params,
    response: z.null(),
    status: 202,
    errors: ['not_found'],
    handler: async ({ principal, params: { provider } }) => {
      if (!(await requestSync(db(), personOf(principal), provider))) {
        throw notConnected();
      }
      return null;
    },
  });
}
