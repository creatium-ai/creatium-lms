import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { claimPhoneAlerts, registerDevice, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { pushAlerts } from '../push.js';
import { google } from './google.js';

const at = new Date('2026-05-01T14:00:00Z');
const minutes = (n: number) => new Date(at.getTime() + n * 60_000);
const { notificationReceipts, notifications, pushDevices, organisations, users } = schema;
const tokyo = 'Asia/Tokyo';
const active = { status: 'active' } as const;
const title = 'New lesson';
const one = '1 new notification';
const name = 'orchid';
const key = 'A'.repeat(43);
const log = vi.fn();
const ok = { succeeded: 1, failed: 0 };
let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  log.mockClear();
  await t.db.delete(organisations);
  org = await seedOrganisation(t.db);
});

const run = (fake: ReturnType<typeof google>, now = at) =>
  pushAlerts(t.db, log, fake.authorize, now);

async function receive(userId: string, sentAt = at, openedAt?: Date) {
  const row = {
    organisationId: org,
    title,
    message: 'Only in the inbox',
    sentAt,
    audience: 'everyone',
    audienceName: 'All',
  } as const;
  const [notice] = await t.db.insert(notifications).values(row).returning();
  await t.db.insert(notificationReceipts).values({
    organisationId: org,
    userId,
    notificationId: notice.id,
    sentAt,
    openedAt,
  });
}

async function learner(token: string, timeZone = 'America/Chicago') {
  const id = await seedPerson(t.db, org, active);
  const person = { organisationId: org, id };
  await registerDevice(t.db, person, { token, key, timeZone, platform: 'android' });
  await receive(id);
  return person;
}

it('delivers at 9 in Chicago and waits from 23 until 9 in Tokyo', async () => {
  const person = await learner(name);
  await registerDevice(t.db, person, { token: 'quiet', key, timeZone: tokyo, platform: 'ios' });
  await learner('east', tokyo);
  const fake = google();
  expect(await run(fake)).toEqual(ok);
  expect(fake.messages).toEqual([
    {
      token: name,
      notification: { title: one },
      android: { ttl: '1200s' },
      apns: { headers: { 'apns-expiration': expect.stringMatching(/^\d{10}$/) } },
      data: { path: '/learner/notifications' },
    },
  ]);
  await run(fake, minutes(599));
  expect(fake.messages).toHaveLength(1);
  expect(await run(fake, minutes(600))).toEqual(ok);
  expect(fake.messages[1].token).toBe('east');
});

it('groups only recent unread receipts and waits exactly 20 minutes', async () => {
  const { id } = await learner(name);
  await receive(id, minutes(-1440));
  await receive(id, minutes(-2), at);
  await receive(id, minutes(-1));
  const fake = google();
  expect(await run(fake)).toEqual(ok);
  expect(fake.messages[0].notification).toEqual({ title: '2 new notifications' });
  await receive(id, minutes(1));
  await run(fake, minutes(19));
  expect(fake.messages).toHaveLength(1);
  expect(await run(fake, minutes(20))).toEqual(ok);
  expect(fake.messages[1].notification).toEqual({ title: one });
  expect(fake.assertions).toHaveLength(1);
});

it('skips a claimed alert when it reaches 24 hours on a later pass', async () => {
  await learner(name);
  const remaining = await claimPhoneAlerts(t.db, at);
  expect(remaining).toHaveLength(1);
  const fake = google();
  await pushAlerts(t.db, log, fake.authorize, minutes(1440), { remaining });
  expect(fake.messages).toEqual([]);
});

it('sends one alert to a phone that also has one left from before', async () => {
  const { id } = await learner(name);
  const left = await claimPhoneAlerts(t.db, at);
  await receive(id, minutes(20));
  const fake = google();
  await pushAlerts(t.db, log, fake.authorize, minutes(20), { remaining: left });
  expect(left).toEqual([]);
  expect(fake.messages).toHaveLength(1);
});

it('skips removed or inactive people, missing devices and closed companies', async () => {
  await learner('closed');
  await t.db.update(organisations).set({ closedAt: at }).where(eq(organisations.id, org));
  org = await seedOrganisation(t.db);
  const removed = await learner('gone');
  await t.db.update(users).set({ scimDeletedAt: at }).where(eq(users.id, removed.id));
  const inactive = await learner('away');
  await t.db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: at })
    .where(eq(users.id, inactive.id));
  await receive(await seedPerson(t.db, org, active));
  const fake = google();
  expect(await run(fake)).toEqual({ succeeded: 0, failed: 0 });
  expect(fake.calls).toEqual([]);
  const rows = await t.db.select().from(notificationReceipts);
  expect(rows.every((row) => !row.pushedAt)).toBe(true);
});

it('removes only refused tokens and keeps a device that changed hands', async () => {
  await learner('invalid');
  await learner('removed');
  const transferred = 'transferred';
  const unrelated = 'unrelated';
  await learner(transferred);
  await learner(unrelated);
  const id = await seedPerson(t.db, org, active);
  const fake = google(async ({ token }) => {
    if (token === transferred) {
      const device = { token, key, platform: 'ios', timeZone: tokyo } as const;
      await registerDevice(t.db, { organisationId: org, id }, device);
    }
    const bad = 'INVALID_ARGUMENT';
    const errorCode = token === 'invalid' ? bad : 'UNREGISTERED';
    const details = token === unrelated ? [] : [{ errorCode }];
    return Response.json(
      { error: { status: bad, details } },
      { status: errorCode === bad ? 400 : 404 },
    );
  });
  expect(await run(fake)).toEqual({ succeeded: 0, failed: 4 });
  const kept = await t.db.select().from(pushDevices);
  expect(kept.map((d) => d.token).sort()).toEqual([transferred, unrelated]);
});

it('counts every device when Google sign-in fails and never logs its response', async () => {
  await learner('first');
  await learner('second');
  const down = async () => {
    throw new Error('private-response');
  };
  expect(await pushAlerts(t.db, log, down, at)).toEqual({ succeeded: 0, failed: 2 });
  expect(JSON.stringify(log.mock.calls)).not.toContain('private-response');
  expect(await run(google())).toEqual({ succeeded: 0, failed: 0 });
});

it('commits before Google, continues after outages and logs only a count', async () => {
  for (let i = 0; i < 7; i++) {
    await learner(name + i);
  }
  let committed = false;
  const fake = google(async ({ token }) => {
    const rows = await t.db.select().from(notificationReceipts);
    committed = rows.every((row) => row.pushedAt !== null);
    if (token.endsWith('0')) {
      throw new Error(token + title);
    }
    return new Response(token, { status: token.endsWith('1') ? 503 : 200 });
  });
  expect(await run(fake)).toEqual({ succeeded: 5, failed: 2 });
  expect(committed).toBe(true);
  expect(log.mock.calls).toEqual([[{ level: 'warn', msg: 'phone alerts failed', failed: 2 }]]);
  expect(await t.db.$count(pushDevices)).toBe(7);
  await run(fake);
  expect(fake.messages).toHaveLength(7);
});
