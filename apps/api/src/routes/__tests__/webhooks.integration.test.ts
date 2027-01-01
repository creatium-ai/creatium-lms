import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_WEBHOOKS, Webhook } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedOrganisation } from '@open-lms/db/testing';
import { createApp } from '../../app.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import {
  added,
  HOOK_URL,
  openWebhookWorld,
  pathOf,
  WEBHOOKS,
} from '../../webhooks/__tests__/webhook-world.js';

const { webhookEndpoints, auditEvents } = schema;
let world: World;
let admin: Actor;

beforeAll(async () => {
  world = await openWebhookWorld();
});
beforeEach(async () => {
  admin = await world.actor(['admin'], await seedOrganisation(world.db));
});
afterAll(() => world.close());

const listed = async (by = admin) => (await by.call('get', WEBHOOKS)).body.items as unknown[];
const withoutSecret = (made: object) => Webhook.parse(made);

describe('adding an address', () => {
  it('answers the secret once, and never again', async () => {
    const response = await admin.call('post', WEBHOOKS, {
      url: HOOK_URL,
      events: ['course.completed'],
    });
    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    const { secret, ...made } = response.body;
    expect(Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).toHaveLength(32);
    expect(made).toMatchObject({
      ...{ url: HOOK_URL, events: ['course.completed'], withNameAndEmail: false, isOn: true },
      ...{ oldSecretUntil: null, needsNewSecret: false, revision: 0 },
    });
    expect(await listed()).toEqual([made]);

    const [row] = await world.db
      .select()
      .from(webhookEndpoints)
      .where(eq(webhookEndpoints.id, made.id));
    const records = await world.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, made.id));
    expect(records).toHaveLength(1);
    const bare = secret.slice('whsec_'.length);
    for (const kept of [row, records, world.logLines()]) {
      expect(JSON.stringify(kept)).not.toContain(bare);
    }
    for (const kept of [records, world.logLines()]) {
      expect(JSON.stringify(kept)).not.toContain('private-part');
    }
  });

  it.each([
    ['http', 'http://hooks.example.test/'],
    ['http to this machine, outside development', 'http://localhost:4000/'],
    ['this machine', 'https://127.0.0.1/'],
    ['this machine by name', 'https://localhost/'],
    ['the place where clouds keep passwords', 'https://169.254.169.254/latest'],
    ['the same place, written otherwise', 'https://2852039166/'],
    ['a login in it', 'https://user:pass@hooks.example.test/'],
  ])('refuses %s, naming the field', async (_what, url) => {
    const response = await admin.call('post', WEBHOOKS, { url, events: ['course.completed'] });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('validation_failed');
    expect(response.body.error.details[0].path).toBe('body.url');
    expect(response.text).not.toContain('user:pass');
    expect(await listed()).toEqual([]);
  });

  it('refuses the eleventh', async () => {
    for (let count = 0; count < MAX_WEBHOOKS; count += 1) {
      await added(admin);
    }
    const eleventh = await admin.call('post', WEBHOOKS, {
      url: HOOK_URL,
      events: ['course.completed'],
    });
    expect(eleventh.status).toBe(409);
    expect(eleventh.body.error.message).toContain('10');
    expect(await listed()).toHaveLength(MAX_WEBHOOKS);
  });
});

describe('changing one', () => {
  it('turns it off and on, and changes what is sent', async () => {
    const { id } = await added(admin);
    const off = await admin.call('patch', pathOf(id), { revision: 0, isOn: false });
    expect(off.body).toMatchObject({ id, isOn: false, url: HOOK_URL, revision: 1 });
    const on = await admin.call('patch', pathOf(id), {
      ...{ revision: 1, isOn: true, withNameAndEmail: true, events: ['course.assigned'] },
    });
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ isOn: true, withNameAndEmail: true, revision: 2 });
    expect(await listed()).toEqual([on.body]);
  });

  it('keeps the secret when the address changes', async () => {
    const { id } = await added(admin);
    const url = 'https://hooks.example.test/two';
    const moved = await admin.call('patch', pathOf(id), { revision: 0, url });
    expect(moved.body).toMatchObject({ url, needsNewSecret: false, revision: 1 });
    expect(moved.body).not.toHaveProperty('secret');
  });

  it('refuses an address it may not call, and leaves the one there', async () => {
    const { id } = await added(admin);
    const url = 'https://127.0.0.1/';
    const refused = await admin.call('patch', pathOf(id), { revision: 0, url });
    expect(refused.status).toBe(400);
    expect(await listed()).toMatchObject([{ url: HOOK_URL, revision: 0 }]);
  });

  it('refuses a change made from an older one', async () => {
    const { id } = await added(admin);
    await admin.call('patch', pathOf(id), { revision: 0, isOn: false });
    for (const change of [{ isOn: true }, { url: 'https://hooks.example.test/two' }]) {
      const late = await admin.call('patch', pathOf(id), { revision: 0, ...change });
      expect(late.status).toBe(409);
      expect(late.body.error.details[0].path).toBe('body.revision');
    }
    expect(await listed()).toMatchObject([{ isOn: false, url: HOOK_URL, revision: 1 }]);
  });
});

describe('a new secret', () => {
  it('is answered once, and says how long the old one lasts', async () => {
    const made = await added(admin);
    const renewed = await admin.call('post', pathOf(made.id, '/secret'), { revision: 0 });
    expect(renewed.status).toBe(200);
    expect(renewed.headers['cache-control']).toBe('no-store');
    const { secret, ...webhook } = renewed.body;
    expect(secret).not.toBe(made.secret);
    const left = Date.parse(webhook.oldSecretUntil) - Date.now();
    expect(Math.abs(left - 24 * 3_600_000)).toBeLessThan(60_000);
    expect(await listed()).toEqual([webhook]);
    expect(JSON.stringify(world.logLines())).not.toContain(secret.slice('whsec_'.length));
  });

  it('is what an address needs whose secret cannot be read any more', async () => {
    const { id } = await added(admin);
    await world.db
      .update(webhookEndpoints)
      .set({ sealedWith: 'a lost key' })
      .where(eq(webhookEndpoints.id, id));
    expect(await listed()).toMatchObject([{ needsNewSecret: true }]);
    const url = 'https://hooks.example.test/two';
    for (const response of [
      await admin.call('patch', pathOf(id), { revision: 0, url }),
      await admin.call('post', pathOf(id, '/test')),
    ]) {
      expect(response.status).toBe(409);
      expect(response.body.error.message).toContain('new secret');
    }
    await admin.call('post', pathOf(id, '/secret'), { revision: 0 });
    // The lost one signs nothing, so nobody is told that it still counts.
    expect(await listed()).toMatchObject([{ needsNewSecret: false, oldSecretUntil: null }]);
  });
});

it('removes one for good', async () => {
  const { id } = await added(admin);
  expect((await admin.call('delete', pathOf(id))).status).toBe(204);
  expect(await listed()).toEqual([]);
  expect((await admin.call('delete', pathOf(id))).status).toBe(404);
});

const ONE: [Parameters<Actor['call']>[0], string, object?][] = [
  ['patch', '', { revision: 0, isOn: false }],
  ['patch', '', { revision: 0, url: 'https://hooks.example.test/two' }],
  ['post', '/secret', { revision: 0 }],
  ['post', '/test'],
  ['delete', ''],
];

describe('who may', () => {
  it('answers the same for an address of another company as for none', async () => {
    const other = await world.actor(['admin'], await seedOrganisation(world.db));
    const theirs = withoutSecret(await added(other));
    for (const [method, rest, body] of ONE) {
      const answers = [
        await admin.call(method, pathOf(theirs.id, rest), body),
        await admin.call(method, pathOf(undefined, rest), body),
      ];
      const [there, none] = answers.map(({ status, body: { error } }) => [status, error.message]);
      expect(there, `${method} ${rest}`).toEqual([404, 'There is no such webhook']);
      expect(none).toEqual(there);
    }
    expect(await listed()).toEqual([]);
    expect(await listed(other)).toEqual([theirs]);
  });

  it('refuses whoever may not change the company’s settings', async () => {
    const made = withoutSecret(await added(admin));
    const author = await world.actor(['author'], admin.organisationId);
    const refused = [
      await author.call('get', WEBHOOKS),
      await author.call('post', WEBHOOKS, { url: HOOK_URL, events: ['course.completed'] }),
    ];
    for (const [method, rest, body] of ONE) {
      refused.push(await author.call(method, pathOf(made.id, rest), body));
    }
    expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 403));
    expect(await listed()).toEqual([made]);
  });
});

describe('the switch', () => {
  it('shows in /ready when it is on and cannot be used', async () => {
    const up = () => Promise.resolve(true);
    const readiness = { database: up, storage: up };
    const response = await request(createApp({ readiness, webhooksBroken: true })).get('/ready');
    expect(response.status).toBe(200);
    expect(response.body.checks).toMatchObject({ webhooks: false });
  });

  it('leaves no route behind when it is off', async () => {
    const off = await openWorld();
    try {
      const signedIn = await off.actor(['admin']);
      const paths = (off.server.locals.routes as { path: string }[]).map(({ path }) => path);
      expect(paths.filter((path) => path.includes('webhook'))).toEqual([]);
      expect((await signedIn.call('get', WEBHOOKS)).status).toBe(404);
    } finally {
      await off.close();
    }
  });
});
