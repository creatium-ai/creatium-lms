import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { findMyCourse } from '../../courses/my-course.js';
import {
  dropEmail,
  emailFailed,
  emailSent,
  endOverdueEmails,
  type TakenEmail,
} from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { readDueLetter } from '../letter.js';
import { COURSE_DUE } from '../settings.js';
import * as w from './world.js';

const { courses, dueReminderSettings, enrolments, mailQueue, organisations, users } = schema;
const past = new Date(Date.now() - 1000);

let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(schema.mailQueueTurn);
  ({ org, someone } = await w.companyWithReminders(t.db));
});

const give = (inDays: number, title?: string, userId = someone) =>
  w.giveDue(t.db, { org, userId, title }, inDays);
const ofCompany = () => eq(dueReminderSettings.organisationId, org);
const taken = async (): Promise<TakenEmail> => {
  await w.look(t.db, org);
  const email = await w.next(t.db);
  expect(email).toBeDefined();
  return email!;
};
const named = async (email: TakenEmail) =>
  (await readDueLetter(t.db, email))?.courses.map(({ id }) => id);

describe('what a reminder says', () => {
  it('marks only deadlines strictly before the database clock as late', async () => {
    const tomorrow = await give(1);
    const others = [await give(0), await give(0), await give(0)];
    const email = await taken();
    // The deadline updates and the letter read share the transaction clock.
    const letter = await t.db.transaction(async (tx) => {
      for (const [index, courseId] of others.entries()) {
        await tx
          .update(enrolments)
          .set({ dueAt: sql`now() + ${index - 1} * interval '1 second'` })
          .where(eq(enrolments.courseId, courseId));
      }
      return readDueLetter(tx, email);
    });
    expect(letter?.courses).toMatchObject([
      { id: others[0], overdue: true },
      { id: others[1], inDays: 0, overdue: false },
      { id: others[2], overdue: false },
      { id: tomorrow, inDays: 1, overdue: false },
    ]);
  });

  it('is who it goes to, the company and all that is due soon or late, the soonest first', async () => {
    const person = {
      email: 'ana@example.test',
      displayName: 'Ana Ruiz',
      status: 'active',
    } as const;
    someone = await seedPerson(t.db, org, person);
    const [{ name, slug }] = await t.db
      .select()
      .from(organisations)
      .where(eq(organisations.id, org));
    const week = await give(7, 'Zoo safety');
    const [soon, late, tomorrow] = [await give(3), await give(-4), await give(1)];
    const art = await give(7, 'Art');
    // Outside of the days of the company.
    await give(8);
    await give(-8);
    const letter = await readDueLetter(t.db, await taken());
    expect(letter).toMatchObject({
      to: 'ana@example.test',
      name: 'Ana Ruiz',
      company: { name, slug },
    });
    expect(letter?.courses.map(({ id, inDays }) => [id, inDays])).toEqual([
      [late, -4],
      [tomorrow, 1],
      [soon, 3],
      [art, 7],
      [week, 7],
    ]);
    expect(letter?.courses[4]).toMatchObject({
      title: 'Zoo safety',
      dueAt: w.endOfDay(7),
      started: false,
    });
    expect(await w.next(t.db)).toBeUndefined();
  });
});

describe('a course that a learning path asks for sooner', () => {
  it('is said to be due on the day its own page shows, and stands in that order', async () => {
    const [asked, other] = [await give(7, 'Asked'), await give(4, 'Other')];
    await w.pathAsks(t.db, { org, userId: someone, courseId: asked }, 1);
    const letter = await readDueLetter(t.db, await taken());
    expect(letter?.courses).toMatchObject([
      { id: asked, dueAt: w.endOfDay(1), inDays: 1 },
      { id: other, inDays: 4 },
    ]);
    const learner = { organisationId: org, userId: someone };
    const page = await findMyCourse(t.db, { ...learner, courseId: asked });
    expect(page).toMatchObject({ course: { pathDueAt: letter?.courses[0].dueAt } });
  });

  it('is named with its own day once the reminders of the path are over', async () => {
    const other = await give(1);
    const courseId = await give(7);
    await w.pathAsks(t.db, { org, userId: someone, courseId }, -20);
    const letter = await readDueLetter(t.db, await taken());
    expect(letter?.courses.map(({ id, inDays }) => [id, inDays])).toEqual([
      [other, 1],
      [courseId, 7],
    ]);
  });

  it('is not named for the path alone, without a day of its own', async () => {
    const week = await give(7);
    const courseId = await seedCourse(t.db, org);
    await enrolByHand(t.db, unnamed(org), { courseId, userId: someone });
    await w.pathAsks(t.db, { org, userId: someone, courseId }, 1);
    expect(await named(await taken())).toEqual([week]);
  });
});

describe('when a reminder has to wait', () => {
  const afterWaitingForInvite = async (days: number) => {
    const invited = await seedPerson(t.db, org, { status: 'invited' });
    const course = await give(7, undefined, invited);
    await w.look(t.db, org);
    expect(await w.next(t.db)).toBeUndefined();
    await endOverdueEmails(t.db, [COURSE_DUE]);
    await w.moveQueue(t.db, invited, course, 7 - days);
    // A deadline at the start of the same UTC day keeps the queued reminder's key.
    await t.db
      .update(enrolments)
      .set({ dueAt: sql`date_trunc('day', ${enrolments.dueAt}, 'UTC')` })
      .where(eq(enrolments.courseId, course));
    await t.db.update(users).set({ status: 'active' }).where(eq(users.id, invited));
    await endOverdueEmails(t.db, [COURSE_DUE]);
    return readDueLetter(t.db, (await w.next(t.db))!);
  };

  it('still goes out seven days after the reminder day when the person signs in', async () => {
    expect((await afterWaitingForInvite(7))?.courses).toMatchObject([{ inDays: 0, overdue: true }]);
  });

  it('does not go out eight days after the reminder day when the person signs in', async () => {
    expect(await afterWaitingForInvite(8)).toBeUndefined();
  });

  it('loses only that reminder after more than twelve hours without a mail server', async () => {
    const course = await give(7);
    await emailFailed(t.db, await taken(), { failure: 'ECONNREFUSED', is: 'unusable' });
    await t.db.update(mailQueue).set({ giveUpAt: sql`give_up_at - interval '13 hours'` });
    await t.db.update(schema.mailQueueTurn).set({
      pausedSince: sql`paused_since - interval '13 hours'`,
      pausedUntil: past,
    });
    expect(await endOverdueEmails(t.db, [COURSE_DUE])).toMatchObject([{ state: 'failed' }]);
    expect(await w.look(t.db, org)).toEqual([]);
    await w.moveQueue(t.db, someone, course, 2);
    expect(await w.look(t.db, org)).toEqual([]);
    await w.moveQueue(t.db, someone, course, 1);
    expect(await named(await taken())).toEqual([course]);
  });
});

describe('right before it is sent', () => {
  const reasons: [string, (course: string) => Promise<unknown>][] = [
    ['the course was completed', () => t.db.update(enrolments).set({ completedAt: past })],
    ['the course was taken away', () => t.db.update(enrolments).set({ removedAt: past })],
    ['the access has ended', () => t.db.update(enrolments).set({ endsAt: past })],
    ['the due date was taken away', () => t.db.update(enrolments).set({ dueAt: null })],
    ['the due date is another one', (course) => w.moveDue(t.db, someone, course, 6)],
    ['the course is not published', () => t.db.update(courses).set({ published: false })],
    [
      'the reminders were turned off',
      () => t.db.update(dueReminderSettings).set({ enabled: false }).where(ofCompany()),
    ],
    [
      'the person was deactivated',
      () =>
        t.db
          .update(users)
          .set({ status: 'deactivated', deactivatedAt: past })
          .where(eq(users.id, someone)),
    ],
    ['the company was closed', () => t.db.update(organisations).set({ closedAt: past })],
  ];
  it.each(reasons)('has nothing left to say when %s', async (_why, change) => {
    const course = await give(7);
    const email = await taken();
    await change(course);
    expect(await readDueLetter(t.db, email)).toBeUndefined();
  });
});

describe('changes while a reminder waits', () => {
  it.each([1, -1])(
    'skips a reminder removed while it waited (days to due date %i)',
    async (days) => {
      await give(days);
      await w.look(t.db, org);
      const change = days > 0 ? { daysBefore: [7] } : { daysAfter: [7] };
      await t.db.update(dueReminderSettings).set(change).where(ofCompany());
      expect(await readDueLetter(t.db, (await w.next(t.db))!)).toBeUndefined();
    },
  );

  it('keeps the same reminder when only the time of the UTC due day changes', async () => {
    const course = await give(7);
    expect(await w.look(t.db, org)).toEqual([[course, -7]]);
    const dueAt = w.endOfDay(7);
    dueAt.setUTCHours(0, 0, 0, 0);
    await t.db.update(enrolments).set({ dueAt }).where(eq(enrolments.courseId, course));
    expect(await w.look(t.db, org)).toEqual([]);
    expect((await readDueLetter(t.db, (await w.next(t.db))!))?.courses).toMatchObject([
      { id: course, dueAt },
    ]);
  });
});

describe('several courses in one reminder', () => {
  it('leaves out one that was completed, and names the other', async () => {
    const [done, open] = [await give(7), await give(7)];
    const email = await taken();
    await t.db
      .update(enrolments)
      .set({ completedAt: past })
      .where(and(eq(enrolments.userId, someone), eq(enrolments.courseId, done)));
    expect(await named(email)).toEqual([open]);
  });

  it('is not sent for a course that is only near, and whose reminder it is not time for', async () => {
    const [asked] = [await give(7), await give(3)];
    const email = await taken();
    await w.moveDue(t.db, someone, asked, 20);
    expect(await named(email)).toBeUndefined();
  });

  it('is no second email of that day', async () => {
    const first = await give(7);
    const email = await taken();
    await emailFailed(t.db, email, { failure: 'EENVELOPE 550', is: 'refused' });
    const second = await give(-1);
    const later = await taken();
    // It names the refused one too.
    expect(await named(later)).toEqual([second, first]);
    await emailSent(t.db, later);
    await t.db.update(mailQueue).set({ sendAt: past }).where(eq(mailQueue.state, 'waiting'));
    const again = (await w.next(t.db))!;
    expect(await readDueLetter(t.db, again)).toBeUndefined();
    await dropEmail(t.db, again);
    expect(await w.look(t.db, org)).toEqual([]);
  });

  describe('while one of that day is on its way', () => {
    const retryIsDue = () =>
      t.db.update(mailQueue).set({ sendAt: past }).where(eq(mailQueue.state, 'waiting'));
    /** Another server looks for something to send before the first one said how it went. */
    const onItsWay = async () => {
      const first = await give(7);
      await emailFailed(t.db, await taken(), { failure: 'EENVELOPE 550', is: 'refused' });
      const second = await give(-1);
      const email = await taken();
      expect(await named(email)).toEqual([second, first]);
      await retryIsDue();
      expect(await w.next(t.db)).toBeUndefined();
      return { email, both: [second, first] };
    };

    it('says nothing more once that one was sent', async () => {
      const { email } = await onItsWay();
      await emailSent(t.db, email);
      expect(await readDueLetter(t.db, (await w.next(t.db))!)).toBeUndefined();
    });

    it('names both courses once when that one failed', async () => {
      const { email, both } = await onItsWay();
      await emailFailed(t.db, email, { failure: 'ETIMEDOUT', is: 'later' });
      const retry = (await w.next(t.db))!;
      expect(await named(retry)).toEqual(both);
      await retryIsDue();
      expect(await w.next(t.db)).toBeUndefined();
      await emailSent(t.db, retry);
      expect(await readDueLetter(t.db, (await w.next(t.db))!)).toBeUndefined();
    });
  });
});
