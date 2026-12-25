import { z } from 'zod';
import {
  ConnectorAppBody,
  ConnectorAppList,
  ConnectorAppSeen,
  type ConnectorAppState,
} from '@open-lms/contracts';
import { listApps, removeApp, saveApp, type ConnectorApp, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { isUnknownApp, personalProvider } from '../modules/connectors/personal.js';
import { type Connectors } from '../modules/connectors/settings.js';
import { actorOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const PATH = '/admin/connector-apps';
const ONE = `${PATH}/:provider`;
const ACCESS = 'context.manage';
const policy = peoplePolicy(ACCESS);
const params = z.object({ provider: z.string().max(64) });
const forbidden = () => new ApiError('forbidden', 'You are not allowed to do this');
const changed = () => new ApiError('conflict', 'Someone changed this connector. Look at it again');

// The path tells it apart from details that are empty or hold a space.
const unknownApp = (name: string) =>
  new ApiError('validation_failed', `${name} does not know this app`, [
    { path: 'app', message: 'Check the client ID and the client secret' },
  ]);

function seenOf({ savedAt }: ConnectorAppSeen): Date | null | undefined {
  if (savedAt === undefined) {
    return undefined;
  }
  return savedAt === 'none' ? null : new Date(savedAt);
}

const usedBy = (app: ConnectorApp | undefined): ConnectorAppState['uses'] => {
  if (!app) {
    return null;
  }
  return app.clientId === null ? 'ready_made' : 'own';
};

// What there is to say of a provider's app, or of none.
const savedOf = (app: ConnectorApp | undefined) => ({
  clientId: app?.clientId ?? null,
  uses: usedBy(app),
  savedAt: app?.savedAt.toISOString() ?? null,
  people: app?.people ?? 0,
  lastSyncedAt: app?.lastSyncedAt?.toISOString() ?? null,
});

function registerList(api: Api, db: () => Database, { personal }: Connectors): void {
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: ConnectorAppList,
    handler: async ({ principal }) => {
      const saved = await listApps(db(), principal.organisationId);
      const { providers = [], returnUrl = '', readyMade } = personal ?? {};
      const items = providers.map(({ id, name }) => ({
        provider: id,
        name,
        returnUrl,
        readyMade: readyMade?.has(id) ?? false,
        ...savedOf(saved.find(({ provider }) => provider === id)),
      }));
      return { items };
    },
  });
}

function registerSave(api: Api, db: () => Database, connectors: Connectors): void {
  api.route({
    method: 'put',
    path: ONE,
    access: ACCESS,
    params,
    query: ConnectorAppSeen,
    body: ConnectorAppBody,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { provider }, query, body }) => {
      const known = personalProvider(connectors, provider);
      if (!known) {
        throw new ApiError('not_found', 'There is no such connector');
      }
      if (await isUnknownApp(connectors, known, body)) {
        throw unknownApp(known.name);
      }
      const { organisationId } = principal;
      const owner = { organisationId, provider, use: 'app' } as const;
      const app = {
        provider,
        clientId: body.clientId,
        ...connectors.box.seal(body.clientSecret, owner),
      };
      const actor = actorOf(principal, requestId);
      const result = await saveApp(db(), actor, policy, app, seenOf(query));
      if (result !== 'saved') {
        throw result === 'changed' ? changed() : forbidden();
      }
      return null;
    },
  });
}

/** Turns a provider on with the server's ready-made app. */
function registerReadyMade(api: Api, db: () => Database, connectors: Connectors): void {
  api.route({
    method: 'put',
    path: `${ONE}/ready-made`,
    access: ACCESS,
    params,
    query: ConnectorAppSeen,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { provider }, query }) => {
      const app = connectors.personal?.readyMade?.get(provider);
      const known = personalProvider(connectors, provider);
      if (!app || !known) {
        throw new ApiError('not_found', 'This server has no ready-made app for this connector');
      }
      if (await isUnknownApp(connectors, known, app)) {
        throw unknownApp(known.name);
      }
      const actor = actorOf(principal, requestId);
      const choice = { provider, clientId: null };
      const result = await saveApp(db(), actor, policy, choice, seenOf(query));
      if (result !== 'saved') {
        throw result === 'changed' ? changed() : forbidden();
      }
      return null;
    },
  });
}

function registerRemove(api: Api, db: () => Database): void {
  api.route({
    method: 'delete',
    path: ONE,
    access: ACCESS,
    params,
    query: ConnectorAppSeen,
    response: z.null(),
    status: 204,
    errors: ['not_found', 'conflict'],
    handler: async ({ principal, requestId, params: { provider }, query }) => {
      const actor = actorOf(principal, requestId);
      const result = await removeApp(db(), actor, policy, provider, seenOf(query));
      if (result === 'changed') {
        throw changed();
      }
      if (result === 'not_allowed') {
        throw forbidden();
      }
      if (result === 'not_found') {
        throw new ApiError('not_found', 'No app is saved for this connector');
      }
      return null;
    },
  });
}

/**
 * The app a company uses at each provider: its own, or the server's ready-made one. Having one is
 * what lets people connect their account there; removing it disconnects them all.
 */
export function registerConnectorAppRoutes(
  api: Api,
  db: () => Database,
  connectors: Connectors,
): void {
  registerList(api, db, connectors);
  registerSave(api, db, connectors);
  registerReadyMade(api, db, connectors);
  registerRemove(api, db);
}
