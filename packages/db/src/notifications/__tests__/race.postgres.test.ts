import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedActor, policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { changeCover, putPicture } from '../../courses/cover.js';
import { rowsOf } from '../../courses/raw.js';
import { holdCompany } from '../../move/move-out.js';
import { auditEvents, notificationReceipts, notifications, organisations } from '../../schema.js';
import {
  createNotification,
  remindNotification,
  openNotification,
  sendDueNotifications,
} from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
let real: RealPostgres;
let db: TestDb;
const draft = { title: 'News', message: 'New courses' };
const role = 'it_admin';
const access = policy('roles');
const everyone = 'everyone';
const targets = ['audience', 'linked'] as const;
const blocked = sql`select 1 from pg_locks
  where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`;
const receiptsFor = (id: string) => eq(notificationReceipts.organisationId, id);

async function duringUpload(held: (typeof targets)[number]) {
  const org = await seedOrganisation(db);
  const actor = await seedActor(db, org, role);
  const audience = { kind: 'course', id: await seedCourse(db, org) } as const;
  const courseId = await seedCourse(db, org);
  const course = held === 'audience' ? audience.id : courseId;
  const picture = { contentType: 'image/png', bytes: Buffer.from('cover') } as const;
  let sent: ReturnType<typeof createNotification> | undefined;
  await changeCover(db, actor, course, async (tx) => {
    sent = createNotification(db, actor, access, { ...draft, audience, courseId });
    await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
    // The upload must be free to take the company lock while the sender waits.
    await tx.execute(sql`select id from organisations where id = ${org} for share nowait`);
    return putPicture(tx, org, course, picture);
  });
  expect(await sent).toMatchObject({ state: 'sent' });
}

async function queue(sendAt: Date) {
  const organisationId = await seedOrganisation(db);
  await seedActor(db, organisationId, role);
  await db.insert(notifications).values({
    ...draft,
    organisationId,
    sendAt,
    audience: 'everyone',
    audienceName: 'Everyone',
  });
  return organisationId;
}

async function duringMove() {
  const first = await queue(new Date(0));
  const moving = await queue(new Date(1));
  let sent: Promise<number> | undefined;
  await db.transaction(async (tx) => {
    await holdCompany(tx, moving);
    sent = sendDueNotifications(db);
    await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
    await tx.execute(
      sql`select id from organisations where id = ${first} for no key update nowait`,
    );
    expect(await tx.$count(notificationReceipts, receiptsFor(first))).toBe(1);
    await tx
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, moving));
  });
  expect(await sent).toBe(1);
  expect(await db.$count(notificationReceipts, receiptsFor(moving))).toBe(0);
  const [row] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.organisationId, moving));
  expect(row.sentAt).toBeNull();
}

describe.skipIf(!url)('concurrent servers', () => {
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'notifications');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real?.close());
  it.each(targets)('can upload a cover for the %s course', duringUpload);
  it('claims a due notification only once', async () => {
    const organisationId = await queue(new Date(0));
    const sent = await Promise.all([sendDueNotifications(db), sendDueNotifications(db)]);
    expect(sent.sort()).toEqual([0, 1]);
    expect(await db.$count(notificationReceipts, receiptsFor(organisationId))).toBe(1);
  });
  it('releases the first company and skips the next if a move pauses it', duringMove);
  it('locks the linked course before the notification and company for a reminder', duringReminder);
  checkReminders();
  checkLimits();
});

function sentRow(row: Awaited<ReturnType<typeof createNotification>>) {
  if (typeof row === 'string' || !('id' in row)) {
    throw new Error('Expected a sent notification');
  }
  return row;
}

async function duringReminder() {
  const org = await seedOrganisation(db);
  const actor = await seedActor(db, org, role);
  const courseId = await seedCourse(db, org);
  const audience = { kind: everyone } as const;
  const input = { ...draft, audience, courseId };
  const row = sentRow(await createNotification(db, actor, access, input));
  const sentAt = new Date(0);
  await db.update(notifications).set({ sentAt }).where(eq(notifications.id, row.id));
  let sent: ReturnType<typeof remindNotification> | undefined;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select id from courses where id = ${courseId} for update`);
    sent = remindNotification(db, actor, access, row.id);
    await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
    await tx.execute(sql`select id from notifications where id = ${row.id} for update nowait`);
    await tx.execute(sql`select id from organisations where id = ${org} for share nowait`);
  });
  expect(await sent).toMatchObject({ reminder: true });
}

function checkReminders() {
  it('sends one reminder to unopened recipients after 24 hours across two admins', async () => {
    const org = await seedOrganisation(db);
    const one = await seedActor(db, org, role);
    const two = await seedActor(db, org, role);
    const input = { ...draft, audience: { kind: everyone } } as const;
    const result = sentRow(await createNotification(db, one, access, input));
    await openNotification(db, one, result.id);
    const press = (actor: typeof one) => remindNotification(db, actor, access, result.id);
    const age = (hours: number) =>
      db
        .update(notifications)
        .set({ sentAt: sql`now()-${hours}::int*interval '1 hour'` })
        .where(eq(notifications.id, result.id));
    await age(23);
    expect(await press(one)).toBe('unavailable');
    await age(24);
    const answers = await Promise.all([press(one), press(two)]);
    expect(answers).toContain('unavailable');
    const sent = answers.find((r) => typeof r === 'object');
    expect(sent).toMatchObject({ reminder: true, recipients: 1, title: draft.title });
    const rows = await db.select().from(notificationReceipts).where(receiptsFor(org));
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.notificationId === sent?.id)).toMatchObject([{ userId: two.id }]);
    expect(await db.$count(notifications, eq(notifications.organisationId, org))).toBe(2);
  });
}

function checkLimits() {
  it('counts the reminder toward the daily limit and records only its title', async () => {
    const org = await seedOrganisation(db);
    const admin = await seedActor(db, org, role);
    const send = () =>
      createNotification(db, admin, access, { ...draft, audience: { kind: everyone } });
    const first = sentRow(await send());
    await db
      .update(notifications)
      .set({ sentAt: new Date(0) })
      .where(eq(notifications.id, first.id));
    for (let i = 0; i < 18; i++) {
      await send();
    }
    expect(await remindNotification(db, admin, access, first.id)).toMatchObject({ reminder: true });
    expect(await send()).toBe('limit');
    const events = await db.select().from(auditEvents).where(eq(auditEvents.targetId, first.id));
    expect(events.find((e) => e.action === 'notification.reminded')?.details).toEqual({
      title: draft.title,
    });
  });
  it('allows only one admin to take the final slot', async () => {
    const org = await seedOrganisation(db);
    const one = await seedActor(db, org, role);
    const two = await seedActor(db, org, role);
    const send = (actor: typeof one) =>
      createNotification(db, actor, access, { ...draft, audience: { kind: everyone } });
    for (let i = 0; i < 19; i++) {
      await send(one);
    }
    const results = await Promise.all([send(one), send(two)]);
    expect(results.filter((r) => r === 'limit')).toHaveLength(1);
    expect(results.filter((r) => typeof r === 'object')).toHaveLength(1);
  });
}
