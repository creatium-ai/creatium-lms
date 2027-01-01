import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedEnrolment, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { startSignIn, type Caller, type SignIn } from '../../__tests__/sign-in.js';
import { leadsTo, outsideAddress } from '../../__tests__/webhooks.js';
import { createApp } from '../../app.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { type Post } from '../../webhooks/post.js';
import { sendWebhooks } from '../../webhooks/send.js';
import { resealWebhooks, type Webhooks } from '../../webhooks/settings.js';

const PATH = '/admin/webhooks';
const KEY = randomBytes(32);
const NEW = {
  url: 'https://hooks.example.test/in',
  events: ['course.completed', 'person.enrolled'],
};
const TOOL = {
  name: 'Typing practice',
  loginUrl: 'https://tool.example.test/login',
  redirectUris: ['https://tool.example.test/launch'],
  jwksUrl: 'https://tool.example.test/keys',
  targetLinkUri: 'https://tool.example.test/launch',
};
let t: OpenTestDb;
let signIn: SignIn;
let admin: Caller;
let org: string;
const box = secretBox(KEY);
const post = vi.fn<Post>();
let webhooks: Webhooks;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await signIn.caller(org, 'it_admin');
  post.mockReset().mockResolvedValue({ httpStatus: 200 });
  webhooks = { box, post, resolve: outsideAddress };
});

const call = (method: 'get' | 'post' | 'put' | 'delete', path = '', by = admin) =>
  request(createApp({ db: t.db, authenticate: signIn.authenticate, webhooks }))
    [method](PATH + path)
    .set({ authorization: `Bearer ${by.token}` });
const add = (body: object = NEW) => call('post').send(body);
const round = () => sendWebhooks({ db: t.db, box, post }, () => true);

describe('an address that is told', () => {
  it('is there only once an admin adds it, and shows its secret that one time', async () => {
    expect((await call('get').expect(200)).body).toEqual({ items: [] });
    const added = await add().expect(201);
    expect(added.headers['cache-control']).toBe('no-store');
    const { secret, ...webhook } = added.body;
    expect(webhook).toMatchObject({ url: NEW.url, events: [...NEW.events].reverse() });
    expect((await call('get')).body).toEqual({ items: [webhook] });
    const [row] = await t.db
      .select()
      .from(schema.webhooks)
      .where(eq(schema.webhooks.id, webhook.id));
    expect(JSON.stringify(row)).not.toContain(secret.replace('whsec_', ''));
    await add().expect(409);
  });

  it('must be https and outside', async () => {
    for (const url of [
      'http://hooks.example.test',
      'https://a:b@hooks.example.test',
      'https://10.0.0.1',
    ]) {
      await add({ ...NEW, url }).expect(400);
    }
    webhooks.resolve = leadsTo('192.168.0.5');
    const refused = await add().expect(400);
    expect(refused.body.error.details[0].path).toBe('body.url');
  });

  it('can belong to an outside tool of the company, and to no other', async () => {
    const values = { ...TOOL, organisationId: org };
    const [{ id: toolId }] = await t.db.insert(schema.ltiTools).values(values).returning();
    expect((await add({ ...NEW, toolId }).expect(201)).body.toolId).toBe(toolId);
    expect((await call('get')).body.tools).toEqual([{ id: toolId, name: TOOL.name }]);
    const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
    expect((await call('get', '', other)).body).toEqual({ items: [] });
    const refused = await call('post', '', other)
      .send({ ...NEW, toolId })
      .expect(409);
    expect(refused.body.error.details[0].path).toBe('toolId');
  });

  it('can have the ids of the directory sync once there is one, and no tool with it', async () => {
    const body = { ...NEW, directoryIds: true };
    expect((await add(body).expect(409)).body.error.details[0].path).toBe('directoryIds');
    await t.db.insert(schema.scimTokens).values({
      ...{ organisationId: org, tokenHash: randomBytes(32).toString('hex') },
      lastUsedAt: new Date(),
    });
    expect((await call('get')).body).toEqual({ items: [], directory: true });
    await add({ ...body, toolId: randomUUID() }).expect(400);
    expect((await add(body).expect(201)).body.directoryIds).toBe(true);
  });

  it('needs the key of the server to keep a secret', async () => {
    webhooks = {};
    expect((await call('get')).body).toEqual({ items: [], needsKey: true });
    await add().expect(409);
  });

  it('is for who may manage the platform, in their own company', async () => {
    const { id } = (await add()).body;
    const manager = await signIn.caller(org, 'manager');
    await call('get', '', manager).expect(403);
    const other = await signIn.caller(await seedOrganisation(t.db), 'it_admin');
    const body = { events: ['certificate.given'], was: NEW.events };
    await call('put', `/${id}`, other).send(body).expect(404);
    await call('delete', `/${id}`, other).expect(404);
    await call('get', `/${id}/deliveries`, other).expect(404);
    await call('post', `/${id}/test`, other).expect(404);
    expect(post).not.toHaveBeenCalled();
    await call('put', `/${id}`).send(body).expect(200);
    await call('put', `/${id}`)
      .send({ events: ['person.enrolled'], was: NEW.events })
      .expect(409);
    await call('delete', `/${id}`).expect(204);
  });
});

describe('the messages', () => {
  it('go out signed with the secret, keep their id at a second try, and are in the list', async () => {
    const { id } = (await add()).body;
    const who = await seedEnrolment(t.db, org, { title: 'Fire safety' });
    post.mockResolvedValueOnce({ httpStatus: 503, failure: 'REFUSED' });
    await round();
    const [[url, first]] = post.mock.calls;
    expect(url).toBe(NEW.url);
    expect(first.body).not.toContain(who.userId);
    expect(JSON.parse(first.body)).toMatchObject({
      type: 'person.enrolled',
      data: { personId: expect.any(String), courseId: who.courseId, courseTitle: 'Fire safety' },
    });
    const failed = (await call('get', `/${id}/deliveries`)).body.items[0];
    expect(failed).toMatchObject({ state: 'waiting', tries: 1, httpStatus: 503 });
    expect(failed.nextTryAt).not.toBeNull();
    const { webhookDeliveries } = schema;
    await t.db
      .update(webhookDeliveries)
      .set({ sendAt: new Date(0) })
      .where(eq(webhookDeliveries.webhookId, id));
    await round();
    const second = post.mock.calls[1][1];
    expect(second.headers['webhook-id']).toBe(first.headers['webhook-id']);
    expect(second.body).toBe(first.body);
    expect((await call('get', `/${id}/deliveries`)).body.items).toMatchObject([
      { state: 'sent', tries: 2, httpStatus: 200, failure: null, nextTryAt: null },
    ]);
  });

  it('can be tried with a test, which says how it went', async () => {
    const { id } = (await add()).body;
    post.mockResolvedValue({ failure: 'NO_ANSWER' });
    const test = await call('post', `/${id}/test`).expect(200);
    expect(test.body).toMatchObject({ event: 'test', state: 'failed', failure: 'NO_ANSWER' });
    expect(JSON.parse(post.mock.calls[0][1].body).data).toEqual({});
    for (let n = 0; n < 4; n += 1) {
      await call('post', `/${id}/test`).expect(200);
    }
    await call('post', `/${id}/test`).expect(409);
  });

  it('wait for nobody else: one address that is down does not hold up another', async () => {
    await add();
    await add({ ...NEW, url: 'https://up.example.test/' });
    post.mockImplementation(async (url) =>
      url === NEW.url ? { failure: 'NO_ANSWER' } : { httpStatus: 200 },
    );
    await seedEnrolment(t.db, org);
    await round();
    expect(post.mock.calls.map(([url]) => url).sort()).toEqual([
      NEW.url,
      'https://up.example.test/',
    ]);
  });
});

describe('a round', () => {
  const MANY = 25;
  /** Adds an address with this many messages to send. */
  async function busy(name: string, messages = MANY): Promise<string> {
    const url = `https://${name}.example.test/${randomUUID()}`;
    const { id } = (await add({ ...NEW, url }).expect(201)).body;
    const one = { organisationId: org, webhookId: id, event: 'person.enrolled' };
    const values = Array.from({ length: messages }, () => ({ ...one, happenedAt: new Date() }));
    await t.db.insert(schema.webhookDeliveries).values(values);
    return url;
  }
  const calls = () => post.mock.calls.map(([url]) => url);

  it('has a share for each address, and one with more goes on after the others', async () => {
    const urls = [await busy('one'), await busy('two'), await busy('three', 1)];
    let now = 0;
    post.mockImplementation(async () => {
      now += 1_000;
      return { httpStatus: 200 };
    });
    await sendWebhooks(
      { db: t.db, box, post },
      () => true,
      () => now,
    );
    // The two with many have one turn of ten at most before it.
    expect(calls().indexOf(urls[2])).toBeLessThanOrEqual(20);
    expect(urls.map((url) => calls().filter((called) => called === url).length)).toEqual([
      MANY,
      MANY,
      1,
    ]);
  });

  it('tells two addresses of a company at the same time, and another company beside them', async () => {
    const first = new Set<string>();
    for (const name of ['one', 'two', 'three', 'four']) {
      first.add(await busy(name, 1));
    }
    org = await seedOrganisation(t.db);
    admin = await signIn.caller(org, 'it_admin');
    const other = await busy('other', 1);
    let letGo: () => void = () => undefined;
    const held = new Promise<void>((done) => (letGo = done));
    let open = 0;
    let most = 0;
    post.mockImplementation(async (url) => {
      if (url === other) {
        letGo();
        return { httpStatus: 200 };
      }
      open += 1;
      most = Math.max(most, open);
      await held;
      open -= 1;
      return { httpStatus: 200 };
    });
    await round();
    expect(most).toBe(2);
    expect(new Set(calls())).toEqual(new Set([...first, other]));
  });
});

describe('the key of the server', () => {
  it('can change: the secrets are sealed again, and without the old key nothing is sent', async () => {
    const { id } = (await add()).body;
    const next = randomBytes(32);
    webhooks.box = secretBox(randomBytes(32));
    expect((await call('get')).body.items[0].secretLost).toBe(true);
    const test = await call('post', `/${id}/test`).expect(200);
    expect(test.body.failure).toBe('SECRET_LOST');
    expect(post).not.toHaveBeenCalled();
    await resealWebhooks(t.db, { box: secretBox(next, KEY) }, () => undefined);
    webhooks.box = secretBox(next);
    expect((await call('post', `/${id}/test`).expect(200)).body.state).toBe('sent');
  });
});
