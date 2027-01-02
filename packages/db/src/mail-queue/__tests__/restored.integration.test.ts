import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { endOverdueEmails, endRestoredEmails, takeEmail } from '../index.js';
import { queueReportEmails } from '../../saved-reports/index.js';
import {
  courses,
  dueReminderSettings,
  mailQueue,
  mailQueueLook,
  reportSchedules,
} from '../../schema.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedReportEmail, seedSavedReport } from '../../__tests__/saved-report-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';

let t: OpenTestDb;
let someone: string;
let waiting: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(mailQueueLook);
  const organisationId = await seedOrganisation(t.db);
  someone = await seedPerson(t.db, organisationId, { status: 'active' });
  const row = { organisationId, userId: someone, kind: 'news', key: 'one' };
  [{ id: waiting }] = await t.db.insert(mailQueue).values(row).returning();
});

const look = () => endRestoredEmails(t.db);
const rowOf = async () => (await t.db.select().from(mailQueue).where(eq(mailQueue.id, waiting)))[0];
const lastLook = (ago: string) =>
  t.db.update(mailQueueLook).set({
    lookedAt: sql`now() - ${ago}::interval`,
    writtenBy: sql`pg_current_xact_id()::xid::text`,
  });

it('changes nothing from one look to the next, nor at the very first', async () => {
  expect(await look()).toEqual([]);
  expect(await look()).toEqual([]);
  await lastLook('23 hours');
  expect(await look()).toEqual([]);
  expect(await rowOf()).toMatchObject({ state: 'waiting' });
  expect(await t.db.select().from(mailQueueLook)).toHaveLength(1);
});

it('sends nothing that waited in a dump that was put back', async () => {
  await look();
  // As a restore does: the same row, written by another transaction.
  const [row] = await t.db.delete(mailQueueLook).returning();
  await t.db.insert(mailQueueLook).values(row);
  const unsent = { id: waiting, userId: someone, kind: 'news' };
  expect(await look()).toEqual([{ ...unsent, state: 'unsure', failure: 'RESTORED' }]);
  expect(await takeEmail(t.db, { kinds: ['news'] })).toBeUndefined();
  expect((await rowOf()).endedAt).not.toBeNull();
  expect(await look()).toEqual([]);
});

it('sends nothing that waited in a copy of the disk, or while all servers stood still', async () => {
  await look();
  await lastLook('25 hours');
  expect(await look()).toMatchObject([{ id: waiting, state: 'unsure' }]);
});

it('sends nothing that was held in a copy of the disk, not even once it may be sent', async () => {
  const { organisationId } = await rowOf();
  const courseId = await seedCourse(t.db, organisationId, { published: false });
  await t.db.update(mailQueue).set({ courseId });
  await look();
  await endOverdueEmails(t.db, ['news']);
  expect(await rowOf()).toMatchObject({ held: true });
  // The course was published and the email sent since. Then the copy from before was put back.
  await lastLook('3 days');
  expect(await look()).toMatchObject([{ id: waiting, state: 'unsure', failure: 'RESTORED' }]);
  await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
  await endOverdueEmails(t.db, ['news']);
  expect(await takeEmail(t.db, { kinds: ['news'] })).toBeUndefined();
});

it('sends what is added after that', async () => {
  await look();
  await lastLook('3 months');
  await look();
  const { organisationId } = await rowOf();
  const row = { organisationId, userId: someone, kind: 'news', key: 'two' };
  await t.db.insert(mailQueue).values(row);
  expect(await look()).toEqual([]);
  expect(await takeEmail(t.db, { kinds: ['news'] })).toMatchObject({ userId: someone });
});

it('resumes at Monday midnight UTC after a Sunday restore when local clocks fall back', async () => {
  const { organisationId } = await rowOf();
  await t.db.insert(dueReminderSettings).values({
    organisationId,
    enabled: true,
    daysBefore: [1],
    daysAfter: [],
    managersSince: new Date(0),
  });
  await look();
  await t.db.update(mailQueueLook).set({ writtenBy: sql`'1'` });
  await t.db.execute(sql`set time zone 'America/New_York'`);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T12:00:00Z'));
  try {
    await look();
    const [settings] = await t.db.select().from(dueReminderSettings);
    expect(settings.lookedAt.toISOString()).toBe('2026-11-02T00:00:00.000Z');
  } finally {
    clock.mockRestore();
    await t.db.execute(sql`reset time zone`);
  }
});

it('sends no report again that may have gone out since the dump was made', async () => {
  const { organisationId } = await rowOf();
  const reportId = await seedSavedReport(t.db, organisationId, someone);
  await seedReportEmail(t.db, { organisationId, userId: someone, reportId });
  await look();
  expect(await queueReportEmails(t.db)).toBe(1);
  const due = { nextAt: new Date(Date.now() - 1000) };
  await t.db.update(reportSchedules).set(due);
  const [row] = await t.db.delete(mailQueueLook).returning();
  await t.db.insert(mailQueueLook).values(row);
  await look();
  const [{ nextAt }] = await t.db.select().from(reportSchedules);
  expect(nextAt.getTime()).toBeGreaterThan(Date.now());
  expect(await queueReportEmails(t.db)).toBe(0);
});
