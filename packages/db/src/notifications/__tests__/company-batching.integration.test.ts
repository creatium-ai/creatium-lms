import { randomUUID } from 'node:crypto';
import { inArray, sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { openTestDb, seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { notificationReceipts, notifications } from '../../schema.js';
import { sendDueNotifications } from '../send.js';

type Receipt = Pick<
  typeof notificationReceipts.$inferSelect,
  'organisationId' | 'notificationId' | 'userId'
>;

async function seedBatch(db: TestDb, day: number) {
  const organisationId = await seedOrganisation(db);
  const userId = await seedPerson(db, organisationId, { status: 'active' });
  const due = Array.from({ length: 12 }, (): Receipt => ({
    organisationId,
    userId,
    notificationId: randomUUID(),
  }));
  const future = randomUUID();
  const draft = {
    organisationId,
    audience: 'everyone' as const,
    audienceName: 'Everyone',
    title: 'Safety update',
    message: 'Read the latest update.',
  };
  await db.insert(notifications).values([
    ...due.map(({ notificationId: id }, index) => ({
      ...draft,
      id,
      sendAt: new Date(Date.UTC(2000, 0, day, 0, 0, index)),
    })),
    { ...draft, id: future, sendAt: sql`now() + interval '1 day'` },
  ]);
  return { due, future };
}

async function expectReceipts(db: TestDb, expected: Receipt[]) {
  const stored = await db
    .select({
      organisationId: notificationReceipts.organisationId,
      notificationId: notificationReceipts.notificationId,
      userId: notificationReceipts.userId,
    })
    .from(notificationReceipts);
  expect(stored).toHaveLength(expected.length);
  expect(stored).toEqual(expect.arrayContaining(expected));
}

it('delivers one due batch per company and keeps the remainder for the next sweep', async () => {
  const { db, close } = await openTestDb();
  try {
    const older = await seedBatch(db, 1);
    const newer = await seedBatch(db, 2);

    expect(await sendDueNotifications(db)).toBe(20);
    await expectReceipts(db, [...older.due.slice(0, 10), ...newer.due.slice(0, 10)]);

    expect(await sendDueNotifications(db)).toBe(4);
    expect(await sendDueNotifications(db)).toBe(0);
    await expectReceipts(db, [...older.due, ...newer.due]);
    const future = await db
      .select({ id: notifications.id, sentAt: notifications.sentAt })
      .from(notifications)
      .where(inArray(notifications.id, [older.future, newer.future]));
    expect(future).toHaveLength(2);
    expect(future.every(({ sentAt }) => sentAt === null)).toBe(true);
  } finally {
    await close();
  }
});
