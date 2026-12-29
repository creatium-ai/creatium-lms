import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import * as assigned from '../../course-emails/__tests__/world.js';
import { readCourseLetter } from '../../course-emails/letter.js';
import { COURSE_ASSIGNED, turnCourseEmails } from '../../course-emails/settings.js';
import * as due from '../../due-reminders/__tests__/world.js';
import { COURSE_DUE } from '../../due-reminders/settings.js';
import { courses, mailQueue, mailQueueTurn, personInvites, users } from '../../schema.js';
import { countNotEmailed, emailFailed, emailSent, endOverdueEmails } from '../index.js';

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
  ({ org, someone } = await assigned.companyWithEmails(t.db));
});

const give = () => assigned.give(t.db, org, someone);
const take = async () => {
  await assigned.tenMinutesLater(t.db, org);
  const email = await assigned.next(t.db);
  expect(email?.userId).toBe(someone);
  return email!;
};
const count = () => countNotEmailed(t.db, org, COURSE_ASSIGNED);
const expireLease = () => t.db.update(mailQueue).set({ sendAt: sql`now() - interval '1 minute'` });

async function invite() {
  await t.db.update(users).set({ status: 'invited' }).where(eq(users.id, someone));
  await t.db.insert(personInvites).values({
    organisationId: org,
    userId: someone,
    tokenHash: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'),
    expiresAt: due.endOfDay(7),
    lastMailOutcome: 'sent',
  });
}

it('withholds the whole course list if the invitation is canceled after pickup', async () => {
  await invite();
  await give();
  await give();
  const email = await take();
  await t.db
    .update(personInvites)
    .set({ cancelledAt: sql`now()` })
    .where(eq(personInvites.userId, someone));
  expect(await readCourseLetter(t.db, email)).toBeUndefined();
});

it('does not use an already accepted link when the learner needs a new invitation', async () => {
  await invite();
  await t.db
    .update(personInvites)
    .set({ acceptedAt: sql`now()` })
    .where(eq(personInvites.userId, someone));
  await give();
  await assigned.tenMinutesLater(t.db, org);
  expect(await assigned.next(t.db)).toBeUndefined();
});

it('leaves reminders and another company’s assignments deliverable when course emails are disabled', async () => {
  const admin = await seedActor(t.db, org, 'it_admin');
  await due.remindersOn(t.db, org);
  await due.giveDue(t.db, { org, userId: someone }, 1);
  await due.look(t.db, org);
  const other = await assigned.companyWithEmails(t.db);
  await assigned.give(t.db, other.org, other.someone);
  await assigned.tenMinutesLater(t.db, other.org);
  await assigned.tenMinutesLater(t.db, org);
  await turnCourseEmails(t.db, admin, policy('roles'), false);
  expect(await due.next(t.db)).toMatchObject({ userId: someone });
  expect(await assigned.next(t.db)).toMatchObject({ userId: other.someone });
  expect(await assigned.next(t.db)).toBeUndefined();
});

it('lets the server that handles reminders resolve a stalled delivery during a rolling upgrade', async () => {
  await due.remindersOn(t.db, org);
  await due.giveDue(t.db, { org, userId: someone }, 1);
  await due.look(t.db, org);
  expect(await due.next(t.db)).toBeDefined();
  await expireLease();
  expect(await endOverdueEmails(t.db, [COURSE_ASSIGNED])).toEqual([]);
  expect(await endOverdueEmails(t.db, [COURSE_DUE])).toMatchObject([
    { userId: someone, state: 'unsure', failure: 'STOPPED' },
  ]);
});

it('clears one uncertain recipient for a batch when a late confirmation arrives', async () => {
  await give();
  await give();
  const email = await take();
  await expireLease();
  await endOverdueEmails(t.db, [COURSE_ASSIGNED]);
  expect(await count()).toEqual({ notSent: 0, unsure: 1 });
  await emailSent(t.db, email);
  expect(await count()).toEqual({ notSent: 0, unsure: 0 });
  expect(await assigned.next(t.db)).toBeUndefined();
});

it('gives a republished course a fresh chance after four earlier refusals', async () => {
  const courseId = await give();
  const refuse = async () => {
    await expireLease();
    await emailFailed(t.db, await take(), { is: 'refused', failure: 'EENVELOPE 550' });
  };
  for (let i = 0; i < 4; i += 1) {
    await refuse();
  }
  for (const published of [false, true]) {
    await t.db.update(courses).set({ published }).where(eq(courses.id, courseId));
    await endOverdueEmails(t.db, [COURSE_ASSIGNED]);
  }
  await refuse();
  await expireLease();
  expect(await assigned.next(t.db)).toMatchObject({ userId: someone });
});
