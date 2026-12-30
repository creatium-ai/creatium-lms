import { expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson } from '@open-lms/db/testing';
import { startNotificationSweep } from '../sweep.js';

it('starts immediately and waits for delivery on shutdown', async () => {
  const { db, close } = await openTestDb();
  try {
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId, { status: 'active' });
    await db.insert(schema.pushDevices).values({
      organisationId,
      userId,
      token: 'orchid',
      keyHash: 'a'.repeat(64),
      platform: 'ios',
      timeZone: 'UTC',
    });
    const [row] = await db
      .insert(schema.notifications)
      .values({
        organisationId,
        title: 'Welcome',
        message: 'Hello',
        audience: 'everyone',
        audienceName: 'Everyone',
      })
      .returning();
    const log = vi.fn();
    const stop = startNotificationSweep(db, log);
    await stop();
    expect(log).not.toHaveBeenCalled();
    expect(await db.select().from(schema.notificationReceipts)).toMatchObject([
      { organisationId, userId, notificationId: row.id, openedAt: null, pushedAt: null },
    ]);
    expect(await db.select().from(schema.backgroundJobs)).toMatchObject([
      { name: 'notifications', outcome: 'worked' },
    ]);
  } finally {
    await close();
  }
});
