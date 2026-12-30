import { expect, it, vi } from 'vitest';
import { registerDevice, schema } from '@open-lms/db';
import { openRealPostgres, seedOrganisation, seedPerson, type TestDb } from '@open-lms/db/testing';
import { pushAlerts } from '../push.js';
import { google } from './google.js';

const url = process.env.TEST_POSTGRES_URL;
const now = new Date('2026-06-18T14:30:00Z');

async function prepare(db: TestDb) {
  const organisationId = await seedOrganisation(db);
  const id = await seedPerson(db, organisationId, { status: 'active' });
  const device = { token: 'lilac', platform: 'ios', timeZone: 'UTC' } as const;
  await registerDevice(db, { organisationId, id }, device);
  const [row] = await db
    .insert(schema.notifications)
    .values({
      organisationId,
      audience: 'everyone',
      audienceName: 'Everyone',
      title: 'News',
      message: 'Private',
      sentAt: now,
    })
    .returning();
  await db.insert(schema.notificationReceipts).values({
    organisationId,
    userId: id,
    notificationId: row.id,
    sentAt: now,
  });
}

it.skipIf(!url)('two sweeps send only one request to Google', async () => {
  const real = await openRealPostgres(url!, 'push_race');
  try {
    const db = real.db as unknown as TestDb;
    await prepare(db);
    const fake = google();
    const sweep = () => pushAlerts(db, vi.fn(), fake.authorize, now);
    const results = await Promise.all([sweep(), sweep()]);
    expect(results.map((r) => r.succeeded).sort()).toEqual([0, 1]);
    expect(results.map((r) => r.failed)).toEqual([0, 0]);
    expect(fake.messages).toHaveLength(1);
    expect(fake.assertions).toHaveLength(1);
  } finally {
    await real.close();
  }
});
