import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { policy, seedActor, seedSignedIn } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { CompanyClosedError } from '../../company-access.js';
import { notificationReceipts, notifications, organisations } from '../../schema.js';
import {
  createNotification,
  deleteNotification,
  openAllNotifications,
  openNotification,
  sendDueNotifications,
} from '../index.js';

let db: OpenTestDb['db'];
let close: OpenTestDb['close'];
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const rights = policy('roles');
const draft = { title: 'Safety day', message: 'Bring your badge', audience: { kind: 'everyone' } };
const later = new Date(Date.now() + 86_400_000).toISOString();

async function setup() {
  const organisationId = await seedOrganisation(db);
  const admin = await seedActor(db, organisationId, 'it_admin');
  const person = { id: await seedSignedIn(db, organisationId), organisationId };
  const write = async (sendAt?: string) => {
    const made = await createNotification(db, admin, rights, { ...draft, sendAt } as never);
    return (made as { id: string }).id;
  };
  return { organisationId, admin, person, write };
}

it('changes nothing for a request that was let in before the company closed for a move', async () => {
  const { organisationId, admin, person, write } = await setup();
  const sent = await write();
  const scheduled = await write(later);
  await db
    .update(organisations)
    .set({ closedAt: new Date() })
    .where(eq(organisations.id, organisationId));
  await expect(deleteNotification(db, admin, rights, scheduled)).rejects.toThrow(
    CompanyClosedError,
  );
  await expect(openNotification(db, person, sent)).rejects.toThrow(CompanyClosedError);
  await expect(openAllNotifications(db, person)).rejects.toThrow(CompanyClosedError);
  const kept = eq(notifications.organisationId, organisationId);
  expect(await db.$count(notifications, kept)).toBe(2);
  const receipts = await db
    .select({ openedAt: notificationReceipts.openedAt })
    .from(notificationReceipts)
    .where(eq(notificationReceipts.organisationId, organisationId));
  expect(receipts.length).toBeGreaterThan(0);
  expect(receipts.every(({ openedAt }) => openedAt === null)).toBe(true);
});

it('gives every other company its turn when one cannot be sent to', async () => {
  const broken = await setup();
  const fine = await setup();
  // More than one share of the company that fails, all of it older.
  for (let at = 0; at < 12; at += 1) {
    await broken.write(later);
  }
  await fine.write(later);
  await db.update(notifications).set({ sendAt: new Date(0) });
  await db
    .update(notifications)
    .set({ sendAt: new Date(1) })
    .where(eq(notifications.organisationId, fine.organisationId));
  await db.execute(
    sql.raw(`create function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'no room'; end $$`),
  );
  await db.execute(
    sql.raw(`create trigger refuse before insert on notification_receipts for each row
      when (new.organisation_id = '${broken.organisationId}') execute function refuse()`),
  );
  const failed = vi.fn();
  expect(await sendDueNotifications(db, failed)).toBe(1);
  expect(failed).toHaveBeenCalledOnce();
  await expect(sendDueNotifications(db)).rejects.toThrow();
});
