import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import {
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  SQLSTATE,
  type TestDb,
} from '../../__tests__/test-db.js';
import { notificationReceipts, notifications, pushDevices } from '../../schema.js';
import { claimPhoneAlerts, registerDevice } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
const at = new Date('2026-06-18T12:00:00Z');
const device = { key: 'A'.repeat(43), platform: 'ios', timeZone: 'UTC' } as const;
let real: RealPostgres;
let db: TestDb;

async function owner() {
  const organisationId = await seedOrganisation(db);
  return { organisationId, id: await seedPerson(db, organisationId, { status: 'active' }) };
}

async function queue() {
  const person = await owner();
  const { organisationId, id: userId } = person;
  await registerDevice(db, person, { ...device, token: 'phone' });
  const row = {
    organisationId,
    audience: 'everyone',
    audienceName: 'All',
    title: 'News',
    message: 'Private',
    sentAt: at,
  } as const;
  const notices = await db.insert(notifications).values([row, row]).returning();
  await db.insert(notificationReceipts).values(
    notices.map(({ id }) => ({
      organisationId,
      userId,
      notificationId: id,
      sentAt: at,
    })),
  );
}

describe.skipIf(!url)('phone alerts on two connections', () => {
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'phone');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real?.close());

  it('rejects a device that names a person in a different company', async () => {
    const { id: userId } = await owner();
    const organisationId = await seedOrganisation(db);
    const insert = db.insert(pushDevices).values({
      platform: device.platform,
      timeZone: device.timeZone,
      token: 'wrong',
      keyHash: 'a'.repeat(64),
      organisationId,
      userId,
    });
    expect(await sqlStateOf(insert)).toBe(SQLSTATE.foreignKey);
  });

  it('claims both receipts together exactly once', async () => {
    await queue();
    const batches = await Promise.all([claimPhoneAlerts(db, at), claimPhoneAlerts(db, at)]);
    expect(batches.flat()).toMatchObject([{ count: 2 }]);
    const rows = await db.select().from(notificationReceipts);
    expect(rows.map((r) => r.pushedAt)).toEqual([at, at]);
  });

  it('keeps ten registrations even with concurrent long tokens', async () => {
    const person = await owner();
    const phones = Array.from({ length: 12 }, () => randomBytes(3072).toString('base64'));
    await Promise.all(phones.map((token) => registerDevice(db, person, { ...device, token })));
    expect(await db.$count(pushDevices, eq(pushDevices.userId, person.id))).toBe(10);
  });
});
