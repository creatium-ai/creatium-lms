import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { allAudit } from '../../__tests__/people.js';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { logTo } from '../../http/request-context.js';
import { NO_CREATIUM, resealCreatiumKeys, type Creatium } from '../../modules/creatium/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const KEY = 'sk_live_made-up-0001';
const installKey = randomBytes(32);
const send = vi.fn<typeof fetch>();
const creatium: Creatium = {
  ...NO_CREATIUM,
  status: 'ready',
  box: secretBox(installKey),
  fetch: send,
};
let t: OpenTestDb;
let signIn: SignIn;
let server: ReturnType<typeof loggedApp>;
let org: string;
let admin: Caller;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
const serverWith = (given?: Creatium) =>
  loggedApp({ db: t.db, authenticate: signIn.authenticate, creatium: given });
beforeEach(async () => {
  await t.db.delete(schema.creatiumKeys);
  send.mockReset();
  send.mockImplementation(async () => new Response('{"ok":true,"data":{"userId":"u1"}}'));
  server = serverWith(creatium);
  org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'it_admin');
});

type Method = 'get' | 'put' | 'post' | 'delete';
const ask = (method: Method, by: Pick<Caller, 'token'> = admin, on = server) => {
  const path = method === 'post' ? '/admin/creatium/check' : '/admin/creatium';
  const agent = request(on.app);
  return agent[method](path).set({ authorization: `Bearer ${by.token}` });
};
const save = (key = KEY, by = admin) => ask('put', by).send({ key });
const check = (body: object = {}, by = admin) => ask('post', by).send(body);
const keySent = (call = 0) =>
  (send.mock.calls[call][1]?.headers as Record<string, string>)['x-api-key'];

it('saves, replaces and removes the key, and only ever shows its end', async () => {
  expect((await ask('get').expect(200)).body).toEqual({ status: 'ready', key: null });
  const saved = await save().expect(200);
  expect(saved.body.key).toEqual({
    lastFour: '0001',
    changedAt: expect.any(String),
    changedBy: expect.any(String),
    unreadable: false,
  });
  expect((await save('ck_live_made-up-0002').expect(200)).body.key.lastFour).toBe('0002');
  expect(await t.db.select().from(schema.creatiumKeys)).toHaveLength(1);
  expect((await ask('delete').expect(200)).body.key).toBeNull();
  await ask('delete').expect(404);
});

it.each(['test-key-0001', 'sk-proj-another-service', `${KEY} ${KEY}`, 'sk_live_', ''])(
  'refuses "%s", which is not a Creatium key, and sends it nowhere',
  async (key) => {
    for (const answer of [await save(key), await check({ key })]) {
      expect(answer.status).toBe(400);
      expect(answer.body.error.details).toMatchObject([
        { path: 'body.key', message: expect.stringContaining('sk_live_ or ck_live_') },
      ]);
    }
    expect(send).not.toHaveBeenCalled();
  },
);

describe('checking a key', () => {
  it('checks only the saved key the admin saw', async () => {
    const seenChangedAt = (await save().expect(200)).body.key.changedAt;
    await check({ seenChangedAt }).expect(200);
    expect(keySent()).toBe(KEY);
    send.mockClear();
    await save('ck_live_made-up-0002').expect(200);
    const stale = await check({ seenChangedAt }).expect(409);
    expect(stale.body.error.details).toMatchObject([{ path: 'seenChangedAt' }]);
    expect(send).not.toHaveBeenCalled();
  });

  it('asks Creatium with the one given, or the saved one', async () => {
    expect((await check({ key: 'sk_live_made-up-0009' }).expect(200)).body).toEqual({
      result: 'ok',
    });
    expect(keySent()).toBe('sk_live_made-up-0009');
    expect(send.mock.calls[0][0]).toBe(`${NO_CREATIUM.address}/auth/me`);
    expect(send.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
    await check().expect(400);
    await save();
    await check().expect(200);
    expect(keySent(1)).toBe(KEY);
  });

  it.each([
    [401, 'key_refused'],
    [403, 'no_access'],
    [402, 'limit_reached'],
    [429, 'limit_reached'],
    [503, 'unreachable'],
  ])('says what a %i means', async (status, result) => {
    send.mockImplementation(async () => new Response(`{"error":"${KEY}"}`, { status }));
    const { text } = await check({ key: KEY }).expect(200);
    expect(JSON.parse(text)).toEqual({ result });
  });

  it('does not take a page of something in between for a yes', async () => {
    send.mockImplementation(async () => new Response('<html>Sign in to the network</html>'));
    expect((await check({ key: KEY })).body).toEqual({ result: 'unreachable' });
    send.mockRejectedValue(new Error(KEY));
    expect((await check({ key: KEY })).body).toEqual({ result: 'unreachable' });
  });
});

it('keeps the key out of answers, logs, the audit log and the plain database', async () => {
  send.mockImplementation(async () => new Response(`{"error":"${KEY}"}`, { status: 401 }));
  const answers = [
    await save(),
    await check({ key: KEY }),
    await save(`${KEY} ${KEY}`),
    await ask('get'),
  ];
  const seen = [
    answers.map(({ text }) => text),
    server.lines(),
    await t.db.select().from(schema.creatiumKeys),
    await allAudit(t),
  ];
  expect(JSON.stringify(seen)).not.toContain(KEY);
  expect(answers[3].text).not.toContain('sealed');
  expect(answers[3].headers['cache-control']).toBe('no-store');
  expect(JSON.stringify(server.lines())).toContain('creatium check failed');
});

describe('who may use it', () => {
  it('is only someone with platform.manage', async () => {
    await save();
    const author = await signIn.caller(org, 'author');
    for (const [by, status] of [
      [author, 403],
      [{ token: 'none' }, 401],
    ] as const) {
      await ask('get', by).expect(status);
      await ask('put', by).send({ key: KEY }).expect(status);
      await ask('post', by).send({}).expect(status);
      await ask('delete', by).expect(status);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('never reads, uses or removes the key of another organisation', async () => {
    await save();
    const peer = await seedOrganisation(t.db);
    const other = await signIn.caller(peer, 'it_admin');
    expect((await ask('get', other)).body.key).toBeNull();
    await check({}, other).expect(400);
    await ask('delete', other).expect(404);
    // Even its row, moved by hand in the database, does not open for them.
    await t.db.update(schema.creatiumKeys).set({ organisationId: peer });
    expect((await ask('get', other).expect(200)).body.key.changedBy).toBeNull();
    await check({}, other).expect(400);
    expect(send).not.toHaveBeenCalled();
  });
});

it.each([undefined, { ...creatium, status: 'internal_only' as const }])(
  'saves nothing and calls nobody on an install that is not set up, but still removes: %#',
  async (given) => {
    await save();
    const limited = serverWith(given);
    await ask('put', admin, limited).send({ key: KEY }).expect(409);
    await ask('post', admin, limited).send({ key: KEY }).expect(409);
    await ask('delete', admin, limited).expect(200);
    expect(send).not.toHaveBeenCalled();
  },
);

describe('changing the install key', () => {
  it('seals the key again at the start, so the old install key can go', async () => {
    await save();
    const next = randomBytes(32);
    const both = { ...creatium, box: secretBox(next, installKey) };
    await resealCreatiumKeys(t.db, both, logTo(server.logger));
    const after = serverWith({ ...creatium, box: secretBox(next) });
    expect((await ask('get', admin, after)).body.key.unreadable).toBe(false);
    await ask('post', admin, after).send({}).expect(200);
    expect(keySent()).toBe(KEY);
  });

  it('says that the key has to be replaced when nothing opens it', async () => {
    await save();
    const lost = { ...creatium, box: secretBox(randomBytes(32)) };
    await resealCreatiumKeys(t.db, lost, logTo(server.logger));
    const after = serverWith(lost);
    expect((await ask('get', admin, after)).body.key.unreadable).toBe(true);
    await ask('post', admin, after).send({}).expect(400);
  });
});
