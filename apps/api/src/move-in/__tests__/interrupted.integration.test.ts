import { randomBytes, randomUUID } from 'node:crypto';
import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { movedLayout, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { fakeMailer } from '../../mail/mailer.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { registerMoveInRoutes } from '../../routes/move-in.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { type MoveInDeps } from '../deps.js';
import { oldLms } from '../old-lms.js';
import * as transport from '../send.js';
import { lookForArrival } from '../worker.js';

const address = 'https://old.example.test';
const code = 'c'.repeat(43);
const key = 'k'.repeat(43);
const path = '/admin/move-in';
let t: OpenTestDb;
let org: string;
let deps: MoveInDeps;
let app: ReturnType<typeof testApp>['app'];
let store: ReturnType<typeof memoryMediaStore>;
let respond: (path: string, body: object) => IncomingMessage | Promise<IncomingMessage>;

function reply(status: number, data?: unknown) {
  const message = new IncomingMessage(new Socket());
  message.statusCode = status;
  if (data !== undefined) {
    message.push(Buffer.from(JSON.stringify(data)));
  }
  message.push(null);
  return message;
}

const normal = (at: string) => {
  switch (at) {
    case '/move/connect':
      return reply(200, { key, company: 'Training' });
    case '/move/size':
      return reply(200, {
        layout: movedLayout(),
        rows: { organisations: 1, users: 2 },
        files: 1,
        bytes: 800,
        sameStorage: false,
      });
    case '/move/pause':
    case '/move/cancel':
      return reply(204);
    default:
      return reply(400);
  }
};

beforeEach(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  const admin = await seedPrincipal(t, org, 'it_admin');
  store = memoryMediaStore();
  deps = {
    db: t.db,
    store,
    box: secretBox(randomBytes(32)),
    mailer: fakeMailer(),
    rules: { allowThisMachine: false, publicOnly: true },
    log: vi.fn(),
  };
  app = testApp((api) => registerMoveInRoutes(api, deps), signedInAs(admin)).app;
  respond = normal;
  vi.spyOn(transport, 'send').mockImplementation(async (url, body) => respond(url.pathname, body));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await t.close();
});

const connect = () => localRequest(app, 'post', path + '/connect', { address, code });
const status = async () => (await localRequest(app, 'get', path)).body;
const work = () => lookForArrival(deps, new AbortController().signal);

it('distinguishes a temporary outage from an invalid code and allows another attempt', async () => {
  respond = () => reply(503);
  expect(await connect()).toMatchObject({
    status: 502,
    body: { error: { code: 'provider_unavailable' } },
  });
  expect(await status()).toMatchObject({ step: 'none' });
  expect(store.keys()).toEqual([]);
  respond = normal;
  expect((await connect()).status).toBe(200);
});

it('cancels the remote move if someone joins the new LMS during the size check', async () => {
  const canceled: object[] = [];
  respond = async (at, body) => {
    if (at === '/move/size') {
      await seedPerson(t.db, org);
    }
    if (at === '/move/cancel') {
      canceled.push(body);
    }
    return normal(at);
  };
  expect((await connect()).status).toBe(409);
  expect(canceled).toEqual([{ key }]);
  expect(await status()).toMatchObject({ step: 'none' });
  expect(await t.db.$count(schema.users)).toBe(2);
});

it('keeps a successful connection and reports the exact storage marker left behind', async () => {
  vi.spyOn(store, 'deletePrefix').mockRejectedValueOnce(new Error('storage busy'));
  expect(await connect()).toMatchObject({ status: 200, body: { step: 'connected' } });
  expect(store.keys()).toHaveLength(1);
  expect(deps.log).toHaveBeenCalledWith(
    expect.objectContaining({ level: 'warn', place: store.keys()[0] }),
  );
});

it('warns when cancellation only succeeded locally and lets cleanup finish', async () => {
  expect((await connect()).status).toBe(200);
  respond = () => reply(503);
  expect(await localRequest(app, 'delete', path)).toMatchObject({
    status: 200,
    body: { oldLmsKnows: false },
  });
  expect(await status()).toMatchObject({ step: 'canceling' });
  await work();
  expect(await status()).toMatchObject({ step: 'none' });
});

it('stops before copying when the source returns two companies for one move', async () => {
  expect((await connect()).status).toBe(200);
  expect((await localRequest(app, 'post', path + '/start')).status).toBe(204);
  const rows = [{ id: randomUUID() }, { id: randomUUID() }];
  respond = (at) => (at === '/move/rows' ? reply(200, { rows, next: null }) : normal(at));
  await work();
  expect(await status()).toMatchObject({
    step: 'copying',
    trouble: 'not_an_lms',
    rows: { copied: 0 },
    files: { copied: 0 },
  });
  expect(await t.db.$count(schema.organisations)).toBe(1);
});

it('rejects a partial response when the entire video was requested', async () => {
  respond = () => reply(206, 'tail');
  const source = oldLms(address, deps.rules);
  await expect(source.file(key, { of: 'video', id: randomUUID() })).rejects.toMatchObject({
    trouble: 'not_an_lms',
  });
});
