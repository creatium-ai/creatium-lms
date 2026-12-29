import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { stored } from '../../__tests__/course-seeds.js';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import * as assigned from '../../course-emails/__tests__/world.js';
import { emailFailed, emailSent, endOverdueEmails } from '../../mail-queue/index.js';
import {
  attempts,
  courses,
  dueReminderSettings,
  enrolments,
  mailQueue,
  mailQueueTurn,
  users,
} from '../../schema.js';
import { readDueLetter, type DueLetter } from '../letter.js';
import { COURSE_DUE } from '../settings.js';
import * as w from './world.js';

let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(mailQueueTurn);
  ({ org, someone } = await w.companyWithReminders(t.db));
});

const give = (days: number) => w.giveDue(t.db, { org, userId: someone }, days);
const take = async () => {
  await w.look(t.db, org);
  const email = await w.next(t.db);
  expect(email?.userId).toBe(someone);
  return email!;
};

it('keeps progress and deadlines separate for two learners of the same course', async () => {
  const courseId = await give(1);
  const other = await seedPerson(t.db, org, { status: 'active', email: 'second@example.test' });
  await assigned.give(t.db, org, other, courseId);
  await w.moveDue(t.db, other, courseId, 7);
  const [first] = await stored.enrolmentsOf(t.db, someone);
  await t.db.insert(attempts).values({ organisationId: org, enrolmentId: first.id });
  await w.look(t.db, org);
  const [owner] = await t.db.select().from(users).where(eq(users.id, someone));
  const letters = new Map<string, DueLetter['courses']>();
  for (let n = 0; n < 2; n += 1) {
    const email = (await w.next(t.db))!;
    const letter = await readDueLetter(t.db, email);
    expect(letter).toBeDefined();
    letters.set(letter!.to, letter!.courses);
    await emailSent(t.db, email);
  }
  expect(letters.get(owner.email)).toMatchObject([{ id: courseId, inDays: 1, started: true }]);
  expect(letters.get('second@example.test')).toMatchObject([
    { id: courseId, inDays: 7, started: false },
  ]);
});

it('uses the corrected address, greeting and course title on a retry', async () => {
  const courseId = await give(7);
  const oldAddress = 'previous@example.test';
  await t.db
    .update(users)
    .set({ email: oldAddress, source: 'scim', scimUserName: oldAddress })
    .where(eq(users.id, someone));
  const first = await take();
  expect((await readDueLetter(t.db, first))?.to).toBe(oldAddress);
  await emailFailed(t.db, first, { is: 'later', failure: 'ETIMEDOUT' });
  const email = 'corrected@example.test';
  await t.db.update(users).set({ email, displayName: 'Lee' }).where(eq(users.id, someone));
  await t.db.update(courses).set({ title: 'Updated safety guide' }).where(eq(courses.id, courseId));
  await t.db.update(mailQueue).set({ sendAt: sql`now()` });
  expect(await readDueLetter(t.db, await take())).toMatchObject({
    to: email,
    name: 'Lee',
    courses: [{ id: courseId, title: 'Updated safety guide' }],
  });
});

it('omits a nearby course at the exact instant access ends while keeping the scheduled one', async () => {
  const open = await give(1);
  const ending = await give(3);
  const email = await take();
  // Both the change and the final read see the same database time.
  const letter = await t.db.transaction(async (tx) => {
    await tx
      .update(enrolments)
      .set({ endsAt: sql`now()` })
      .where(eq(enrolments.courseId, ending));
    return readDueLetter(tx, email);
  });
  expect(letter?.courses.map(({ id }) => id)).toEqual([open]);
});

it('does not send another reminder today after an unconfirmed handoff', async () => {
  await give(1);
  await emailFailed(t.db, await take(), { is: 'unsure', failure: 'ETIMEDOUT' });
  await give(-1);
  expect(await w.look(t.db, org)).toEqual([]);
});

it('suppresses an already queued follow-up when the first sender stopped without an answer', async () => {
  await give(1);
  const first = await take();
  const next = await give(7);
  expect(await w.look(t.db, org)).toEqual([[next, -7]]);
  await t.db
    .update(mailQueue)
    .set({ sendAt: sql`now() - interval '1 minute'` })
    .where(eq(mailQueue.claim, first.claim));
  await endOverdueEmails(t.db, [COURSE_DUE]);
  const followUp = await w.next(t.db);
  expect(followUp).toBeDefined();
  expect(await readDueLetter(t.db, followUp!)).toBeUndefined();
});

it('still reminds someone who got a new course email today', async () => {
  await assigned.turnOn(t.db, org);
  const course = await give(1);
  await assigned.tenMinutesLater(t.db, org);
  await emailSent(t.db, (await assigned.next(t.db))!);
  expect((await readDueLetter(t.db, await take()))?.courses).toMatchObject([{ id: course }]);
});

it('drops upcoming courses from a late reminder when advance notices are disabled', async () => {
  const late = await give(-1);
  const today = await give(0);
  await give(3);
  const email = await take();
  await t.db
    .update(dueReminderSettings)
    .set({ daysBefore: [] })
    .where(eq(dueReminderSettings.organisationId, org));
  expect((await readDueLetter(t.db, email))?.courses.map(({ id }) => id)).toEqual([late, today]);
});
