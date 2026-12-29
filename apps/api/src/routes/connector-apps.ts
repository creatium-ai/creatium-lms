import { z } from 'zod';
import { type ProviderApp } from '@open-lms/connectors';
import {
  ConnectorAppBody,
  ConnectorAppList,
  ConnectorAppSeen,
  type ConnectorAppState,
} from '@open-lms/contracts';
import {
  listApps,
  removeApp,
  saveApp,
  type ConnectorApp,
  type Database,
  type PeopleActor,
  type SavedApp,
  type SeenApp,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { isInUse, isNoneInUse } from '../modules/connectors/app-in-use.js';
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

type Saved = Omit<ConnectorAppState, 'provider' | 'name' | 'returnUrl' | 'readyMade'>;

const NONE_SAVED: Saved = {
  clientId: null,
  uses: null,
  savedAt: null,
  people: 0,
  lastSyncedAt: null,
  refused: false,
};

const savedOf = ({ clientId, savedAt, people, lastSyncedAt, refused }: ConnectorApp): Saved => ({
  clientId,
  uses: clientId === null ? 'ready_made' : 'own',
  savedAt: savedAt.toISOString(),
  people,
  lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
  refused,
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
      const items = providers.map(({ id, name }) => {
        const app = saved.find(({ provider }) => provider === id);
        const isReadyMade = readyMade?.has(id) ?? false;
        const about = app ? savedOf(app) : NONE_SAVED;
        return { provider: id, name, returnUrl, readyMade: isReadyMade, ...about };
      });
      return { items };
    },
  });
}

/** Saves an app. When the same one is there already, this is a second send, and it is saved. */
async function save(
  { db, box, actor }: { db: Database; box: Connectors['box']; actor: PeopleActor },
  app: SavedApp,
  given: ProviderApp | null,
  seen: SeenApp,
): Promise<null> {
  const result = await saveApp(db, actor, policy, app, seen);
  if (result === 'not_allowed') {
    throw forbidden();
  }
  const of = { organisationId: actor.organisationId, provider: app.provider };
  if (result === 'changed' && !(await isInUse(db, box, of, given))) {
    throw changed();
  }
  return null;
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
      return save({ db: db(), box: connectors.box, actor }, app, body, seenOf(query));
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
      return save({ db: db(), box: connectors.box, actor }, choice, null, seenOf(query));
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
      // One that was seen and is gone is what was asked for.
      if (result === 'changed' && !(await isNoneInUse(db(), { ...actor, provider }))) {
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
