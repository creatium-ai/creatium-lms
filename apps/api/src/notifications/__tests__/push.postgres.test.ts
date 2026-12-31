import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerDevice, schema, type PhoneAlert } from '@open-lms/db';
import {
  openRealPostgres,
  seedOrganisation,
  seedPerson,
  type RealPostgres,
  type TestDb,
} from '@open-lms/db/testing';
import { pushAlerts } from '../push.js';
import { google } from './google.js';

const url = process.env.TEST_POSTGRES_URL;
const now = new Date('2026-06-18T14:30:00Z');
const device = { token: 'lilac', key: 'A'.repeat(43), platform: 'ios', timeZone: 'UTC' } as const;
const { notificationReceipts, notifications, organisations, pushDevices } = schema;
const title = 'News';
const skipped = { succeeded: 0, failed: 0 };
let real: RealPostgres;
let db: TestDb;

async function prepare(token: string = device.token) {
  const organisationId = await seedOrganisation(db);
  const id = await seedPerson(db, organisationId, { status: 'active' });
  await registerDevice(db, { organisationId, id }, { ...device, token });
  const [row] = await db
    .insert(notifications)
    .values({
      organisationId,
      audience: 'everyone',
      audienceName: 'Everyone',
      title,
      message: 'Private',
      sentAt: now,
    })
    .returning();
  await db.insert(notificationReceipts).values({
    organisationId,
    userId: id,
    notificationId: row.id,
    sentAt: now,
  });
  return { organisationId, id };
}

async function between(change: () => Promise<unknown>, clock = now) {
  const fake = google();
  const counts = await pushAlerts(
    db,
    vi.fn(),
    async () => {
      await change();
      return fake.authorize();
    },
    clock,
  );
  return { counts, messages: fake.messages };
}

async function concurrentSweeps() {
  await prepare();
  const fake = google();
  const sweep = () => pushAlerts(db, vi.fn(), fake.authorize, now);
  const results = await Promise.all([sweep(), sweep()]);
  expect(results.map((r) => r.succeeded).sort()).toEqual([0, 1]);
  expect(results.map((r) => r.failed)).toEqual([0, 0]);
  expect(fake.messages).toHaveLength(1);
  expect(fake.assertions).toHaveLength(1);
}

async function quietHours() {
  await prepare();
  const clock = new Date('2026-06-18T22:59:59Z');
  const result = await between(async () => clock.setUTCSeconds(60), clock);
  expect(result).toEqual({ counts: skipped, messages: [] });
  expect(await db.select().from(notificationReceipts)).toMatchObject([{ pushedAt: null }]);
  const morning = new Date('2026-06-19T09:00:00Z');
  const fake = google();
  await pushAlerts(db, vi.fn(), fake.authorize, morning);
  expect(fake.messages).toMatchObject([{ notification: { title: '1 new notification' } }]);
}

async function deadline(shared: boolean) {
  const owner = await prepare();
  const tokens = Array.from({ length: 5 }, (_, i) => 'phone-' + i);
  for (const token of tokens) {
    if (shared) {
      await registerDevice(db, owner, { ...device, token });
    } else {
      await prepare(token);
    }
  }
  const remaining: PhoneAlert[] = [];
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const fake = google(() => {
    clock.mockReturnValue(60_000);
    return new Response();
  });
  const sweep = () => pushAlerts(db, vi.fn(), fake.authorize, now, { remaining });
  try {
    const first = await sweep();
    expect(first.succeeded).toBeGreaterThan(0);
    expect(first.succeeded).toBeLessThanOrEqual(4);
    expect(first.failed).toBe(0);
    const rows = await db.select().from(notificationReceipts);
    expect(rows.filter((r) => !r.pushedAt)).toHaveLength(shared ? 0 : 6 - first.succeeded);
    expect(await sweep()).toEqual({ succeeded: 6 - first.succeeded, failed: 0 });
    expect(new Set(fake.messages.map((m) => m.token)).size).toBe(6);
  } finally {
    clock.mockRestore();
  }
}

async function refresh() {
  const owner = await prepare();
  const [first] = await db.select().from(pushDevices);
  const fake = google(async () => {
    await registerDevice(db, owner, device);
    return Response.json({ error: { status: 'UNREGISTERED' } }, { status: 404 });
  });
  const authorize = async () => {
    await registerDevice(db, owner, device);
    return fake.authorize();
  };
  await pushAlerts(db, vi.fn(), authorize, now);
  expect(fake.messages).toMatchObject([{ notification: { title: '1 new notification' } }]);
  expect(await db.select().from(pushDevices)).toMatchObject([{ id: first.id }]);
}

describe.skipIf(!url)('phone delivery', () => {
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'push_race');
    db = real.db as unknown as TestDb;
  });
  beforeEach(async () => {
    await db.delete(organisations);
  });
  afterAll(() => real?.close());

  it('sends once when two sweeps overlap', concurrentSweeps);
  it('waits until morning when the clock reaches 23 after the claim', quietHours);
  it('leaves unstarted receipts for the next pass after a minute', () => deadline(false));
  it('resumes the remaining phones for one receipt', () => deadline(true));
  it('uses a refreshed phone and keeps a later registration after refusal', refresh);

  it('checks the current owner after a transfer', async () => {
    await prepare();
    const next = await prepare('other');
    const result = await between(() => registerDevice(db, next, device));
    expect(result.messages).toMatchObject([{ token: 'other' }]);
  });

  it('checks the receipt after it is opened', async () => {
    await prepare();
    const result = await between(() => db.update(notificationReceipts).set({ openedAt: now }));
    expect(result).toEqual({ counts: skipped, messages: [] });
  });

  it('checks the company after it closes', async () => {
    const owner = await prepare();
    const mine = eq(organisations.id, owner.organisationId);
    const result = await between(() => db.update(organisations).set({ closedAt: now }).where(mine));
    expect(result).toEqual({ counts: skipped, messages: [] });
  });
});
