import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { createAuthenticate } from '../../auth/authenticate.js';
import { account } from '../../notifications/__tests__/google.js';
import { createApp } from '../../app.js';

const path = '/me/devices';
const token = 'test-phone';
const key = 'A'.repeat(43);
const phone = { token, key, platform: 'ios', timeZone: 'Europe/Berlin' };
const devices = schema.pushDevices;
let t: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
});
afterAll(() => t.close());

async function learner(organisationId = org) {
  const id = await seedPerson(t.db, organisationId, { status: 'active' });
  const authenticate = signedInAs({ ...PERSON, organisationId, id });
  const app = createApp({ db: t.db, authenticate, pushEnabled: true });
  return {
    id,
    put: (body: object) => request(app).put(path).send(body),
    remove: (body: object) => request(app).delete(path).send(body),
  };
}

const rows = (id: string) => t.db.select().from(devices).where(eq(devices.userId, id));

it('lets a signed-in phone check for alerts without a database', async () => {
  const app = createApp({ authenticate: signedInAs(PERSON), pushEnabled: true });
  await request(app).get(path).expect(204, '').expect('Cache-Control', 'no-store');
});

it('hides all device routes when off and requires sign-in when enabled', async () => {
  const env = 'PUSH_FCM_KEY';
  vi.stubEnv(env, undefined);
  const off = createApp();
  vi.stubEnv(env, JSON.stringify(account));
  const unused = () => Promise.reject(new Error('No token'));
  const on = createApp({ authenticate: createAuthenticate(unused, unused) });
  vi.unstubAllEnvs();
  await request(off).get(path).expect(404);
  await request(on).get(path).expect(401);
  for (const method of ['put', 'delete'] as const) {
    await request(off)[method](path).send(phone).expect(404);
    await request(on)[method](path).send(phone).expect(401);
  }
});

it('never accepts an owner or company from the body', async () => {
  const me = await learner();
  await me.put({ ...phone, organisationId: other }).expect(400);
  await me.put({ ...phone, timeZone: 'UTC+20' }).expect(400);
  await me.put({ ...phone, timeZone: 'ACT' }).expect(400);
  await me.put({ ...phone, token: 'z'.repeat(4097) }).expect(400);
  await me.remove({ token, userId: me.id }).expect(400);
  expect(await rows(me.id)).toEqual([]);
});

it('keeps the registration when another person uses a different key', async () => {
  const me = await learner();
  const device = { ...phone, token: 'blue' };
  await me.put(device).expect(204);
  const [first] = await rows(me.id);
  expect(first.keyHash).toBe(createHash('sha256').update(key).digest('hex'));
  const rotated = { ...device, key: 'w'.repeat(43) };
  await me.put(rotated).expect(204);
  const [current] = await rows(me.id);
  expect(current.keyHash).toBe(createHash('sha256').update(rotated.key).digest('hex'));
  for (const person of [await learner(), await learner(other)]) {
    const { body } = await person.put({ ...device, platform: 'android' }).expect(409);
    expect(body.error.message).toBe('Get a new device token and try again.');
    await person.put({ ...device, token: 'fresh-' + person.id }).expect(204);
    await person.remove({ token: 'fresh-' + person.id }).expect(204);
    expect(await rows(person.id)).toEqual([]);
    expect(await rows(me.id)).toEqual([current]);
  }
  const next = await learner(other);
  await next.put(rotated).expect(204);
  expect(await rows(next.id)).toMatchObject([{ token: device.token }]);
  expect(await rows(me.id)).toEqual([]);
});

it('the same phone can change account', async () => {
  const me = await learner();
  const peer = await learner();
  const next = await learner(other);
  await me.put(phone).expect(204).expect('Cache-Control', 'no-store');
  const [first] = await rows(me.id);
  const changed = { token, platform: 'android', timeZone: 'Asia/Tokyo' };
  await me.put({ ...changed, key }).expect(204);
  expect(await rows(me.id)).toMatchObject([
    { ...changed, id: first.id, createdAt: first.createdAt },
  ]);
  await peer.remove({ token }).expect(204);
  await next.remove({ token }).expect(204);
  expect(await rows(me.id)).toHaveLength(1);
  await next.put(phone).expect(204);
  expect((await rows(next.id))[0].id).not.toBe(first.id);
  await me.remove({ token }).expect(204);
  expect(await rows(me.id)).toEqual([]);
  expect(await rows(next.id)).toMatchObject([{ organisationId: other, userId: next.id, token }]);
  await next.remove({ token }).expect(204).expect('Cache-Control', 'no-store');
  expect(await rows(next.id)).toEqual([]);
});

it('evicts the least recently seen device and shares the rate limit', async () => {
  const me = await learner();
  const add = (i: number) => me.put({ ...phone, token: 'set-' + i }).expect(204);
  for (let i = 0; i < 10; i++) {
    await add(i);
  }
  await add(0);
  await add(10);
  const kept = (await rows(me.id)).map((d) => d.token);
  expect(kept).toHaveLength(10);
  expect(kept).toContain('set-0');
  expect(kept).not.toContain('set-1');
  for (let i = 12; i < 30; i++) {
    await me.remove({ token }).expect(204);
  }
  await me.put(phone).expect(429).expect('Retry-After', /\d+/);
  await t.db.delete(schema.users).where(eq(schema.users.id, me.id));
  expect(await rows(me.id)).toEqual([]);
});
