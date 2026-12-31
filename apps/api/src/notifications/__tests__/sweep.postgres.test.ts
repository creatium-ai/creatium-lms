import { readJobs, requestRetry, schema, type Database } from '@open-lms/db';
import { openRealPostgres } from '@open-lms/db/testing';
import { sql } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { settings } from './google.js';
import * as phone from '../push.js';
import { startNotificationSweep } from '../sweep.js';

const { organisations, users, notifications, notificationReceipts } = schema;
const url = process.env.TEST_POSTGRES_URL;
const FAULTED_ORG = '628579c6-61aa-4b7e-be89-dd00cc5a575a';
const worked = 'worked';
const ROUND_MS = 30_000;

async function enqueue(db: Database, name: string, sendAt: Date, id?: string) {
  const [org] = await db.insert(organisations).values({ id, name }).returning();
  const [user] = await db
    .insert(users)
    .values({
      organisationId: org.id,
      email: `${name}@example.test`,
      status: 'active',
    })
    .returning();
  const [notification] = await db
    .insert(notifications)
    .values({
      organisationId: org.id,
      title: 'New learning',
      message: 'Hello',
      audience: 'everyone',
      audienceName: 'Everyone',
      sendAt,
    })
    .returning();
  return { notificationId: notification.id, userId: user.id, organisationId: org.id };
}

const currentRun = async (db: Database) =>
  (await readJobs(db)).find(({ name }) => name === 'notifications');
const receipts = (db: Database) => db.select().from(notificationReceipts);
const pollRun = (db: Database) => expect.poll(() => currentRun(db), { timeout: 10_000 });

async function failReceiptsForOneCompany(db: Database) {
  // The scratch fixture UUID is fixed; only this company's delivery transaction can fail.
  await db.execute(
    sql.raw(`alter table notification_receipts add constraint test_reject_receipt
    check (organisation_id <> '${FAULTED_ORG}'::uuid)`),
  );
}

async function checkPartialRun(db: Database, lastSuccess?: Date | null) {
  await pollRun(db).toMatchObject({
    outcome: 'partly',
    failures: 1,
    lastSuccess,
  });
  const partial = await currentRun(db);
  if (!partial) {
    throw new Error('Expected a partial notification run');
  }
  expect(await requestRetry(db, 'notifications', partial.runId)).toBe('refused');
  return partial;
}

it.skipIf(!url)(
  'continues the sweep when a company fails and recovers without redelivery',
  async () => {
    const pg = await openRealPostgres(url ?? '', 'notification_sweep');
    const { db } = pg;
    const log = vi.fn();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const stop = startNotificationSweep(db, log);
    try {
      await pollRun(db).toMatchObject({ outcome: worked, lastSuccess: expect.any(Date) });
      const before = await currentRun(db);
      const delayed = await enqueue(db, 'delayed', new Date(0), FAULTED_ORG);
      const healthy = await enqueue(db, 'healthy', new Date(1));
      await failReceiptsForOneCompany(db);

      await vi.advanceTimersByTimeAsync(ROUND_MS);
      const partial = await checkPartialRun(db, before?.lastSuccess);
      expect(await receipts(db)).toMatchObject([healthy]);
      const [delivery] = await receipts(db);
      expect(log).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ msg: 'notification sweep failed' }),
      );

      await db.execute(sql`alter table notification_receipts drop constraint test_reject_receipt`);
      await vi.advanceTimersByTimeAsync(ROUND_MS);
      await pollRun(db).toMatchObject({ outcome: worked, failures: 0, retryRunId: null });
      const recovered = await currentRun(db);
      expect(recovered?.runId).not.toBe(partial.runId);
      expect(recovered?.lastSuccess?.getTime()).toBeGreaterThan(
        before?.lastSuccess?.getTime() ?? 0,
      );
      const delivered = await receipts(db);
      expect(delivered).toHaveLength(2);
      expect(delivered).toContainEqual(delivery);
      expect(delivered).toContainEqual(expect.objectContaining(delayed));
    } finally {
      await stop();
      vi.useRealTimers();
      await pg.close();
    }
  },
);

it.skipIf(!url)('runs the next inbox sweep during a phone pass and waits on stop', async () => {
  const pg = await openRealPostgres(url!, 'phone_pass');
  const { db } = pg;
  const first = await enqueue(db, 'first', new Date(0));
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const push = vi.spyOn(phone, 'pushAlerts').mockImplementation(async () => {
    await pending;
    return { succeeded: 0, failed: 0 };
  });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const stop = startNotificationSweep(db, vi.fn(), settings);
  try {
    await expect.poll(() => push.mock.calls.length, { timeout: 10_000 }).toBe(1);
    expect(await receipts(db)).toMatchObject([first]);
    await pollRun(db).toMatchObject({ outcome: worked });
    await enqueue(db, 'second', new Date(1));
    await vi.advanceTimersByTimeAsync(ROUND_MS);
    await expect.poll(() => receipts(db), { timeout: 10_000 }).toHaveLength(2);
    const stopped = vi.fn();
    const done = stop().then(stopped);
    await pollRun(db).toMatchObject({ outcome: worked });
    expect(push).toHaveBeenCalledOnce();
    expect(stopped).not.toHaveBeenCalled();
    finish();
    await done;
    expect(stopped).toHaveBeenCalledOnce();
  } finally {
    finish();
    await stop();
    push.mockRestore();
    vi.useRealTimers();
    await pg.close();
  }
});
