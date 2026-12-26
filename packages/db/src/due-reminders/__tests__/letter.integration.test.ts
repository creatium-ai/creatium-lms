import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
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
  ({ org, someone } = await w.companyWithReminders(t.db));
});

const give = (inDays: number, title?: string, userId = someone) =>
  w.giveDue(t.db, { org, userId, title }, inDays);
const taken = async (): Promise<TakenEmail> => {
  await w.look(t.db, org);
  const email = await w.next(t.db);
  expect(email).toBeDefined();
  return email!;
};
const named = async (email: TakenEmail) =>
  (await readDueLetter(t.db, email))?.courses.map(({ id }) => id);

describe('what a reminder says', () => {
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
    expect(letter?.courses[4]).toMatchObject({ title: 'Zoo safety', dueAt: w.endOfDay(7) });
    expect(await w.next(t.db)).toBeUndefined();
  });

  it('is told once to somebody whose invite was held until it was too late', async () => {
    const invited = await seedPerson(t.db, org, { status: 'invited' });
    const course = await give(7, undefined, invited);
    await w.look(t.db, org);
    expect(await w.next(t.db)).toBeUndefined();
    await endOverdueEmails(t.db, [COURSE_DUE]);
    // They sign in after twenty days.
    await w.moveQueue(t.db, invited, course, -13);
    await t.db.update(users).set({ status: 'active' }).where(eq(users.id, invited));
    await endOverdueEmails(t.db, [COURSE_DUE]);
    const letter = await readDueLetter(t.db, (await w.next(t.db))!);
    expect(letter?.courses).toMatchObject([{ id: course, inDays: -13 }]);
  });
});

describe('right before it is sent', () => {
  const ofCompany = () => eq(dueReminderSettings.organisationId, org);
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
});
