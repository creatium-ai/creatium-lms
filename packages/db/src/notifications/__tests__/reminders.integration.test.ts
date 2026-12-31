import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { policy, seedActor, seedSignedIn } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { notificationReceipts, notifications, users } from '../../schema.js';
import { createNotification, remindNotification } from '../index.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const rights = policy('roles');
const draft = { title: 'Update', message: 'Welcome', audience: { kind: 'everyone' } } as const;
function sent(result: string | { id: string } | { unavailable: number[] }) {
  if (typeof result === 'string' || !('id' in result)) {
    throw new Error('Expected a sent notification');
  }
  return result.id;
}

async function setup() {
  const org = await seedOrganisation(db);
  const admin = await seedActor(db, org, 'it_admin');
  const learner = await seedSignedIn(db, org);
  const original = sent(await createNotification(db, admin, rights, draft));
  async function remind(id: string) {
    await db
      .update(notifications)
      .set({ sentAt: new Date(0) })
      .where(eq(notifications.id, id));
    return remindNotification(db, admin, rights, id);
  }
  return { admin, learner, original, remind };
}

it('delivers only to people who are still active when the reminder goes out', async () => {
  const { admin, learner, original, remind } = await setup();
  await db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, learner));
  const copy = sent(await remind(original));
  const receipts = await db
    .select({ userId: notificationReceipts.userId })
    .from(notificationReceipts)
    .where(eq(notificationReceipts.notificationId, copy));
  expect(receipts).toEqual([{ userId: admin.id }]);
});

it('refuses to remind an unopened reminder even after 24 hours', async () => {
  const { original, remind } = await setup();
  const copy = sent(await remind(original));
  expect(await remind(copy)).toBe('unavailable');
});
