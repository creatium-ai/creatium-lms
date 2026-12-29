import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { dropEmail, emailSent, endOverdueEmails, type TakenEmail } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { readCourseLetter } from '../letter.js';
import { COURSE_ASSIGNED } from '../settings.js';
import { companyWithEmails, give, next, takeAway, tenMinutesLater, waitingFor } from './world.js';

const { courseEmailSettings, courses, enrolments, mailQueue, organisations, users } = schema;
const DAY = 86_400_000;

let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  ({ org, someone } = await companyWithEmails(t.db));
});

const taken = async (): Promise<TakenEmail> => {
  await tenMinutesLater(t.db, org);
  const email = await next(t.db);
  expect(email?.userId).toBe(someone);
  return email!;
};
const read = async () => readCourseLetter(t.db, await taken());

describe('what an email about new courses says', () => {
  it('is who it goes to, the company and the courses, the soonest due first', async () => {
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
    const [zoo, art, due] = [
      await seedCourse(t.db, org, { title: 'Zoo safety' }),
      await seedCourse(t.db, org, { title: 'Art' }),
      await seedCourse(t.db, org, { title: 'With a date' }),
    ];
    const dueAt = new Date(Date.now() + 9 * DAY);
    await give(t.db, org, someone, zoo);
    await give(t.db, org, someone, art);
    await enrolByHand(t.db, unnamed(org), { courseId: due, userId: someone, dueAt });
    expect(await read()).toEqual({
      to: 'ana@example.test',
      name: 'Ana Ruiz',
      company: { name, slug },
      courses: [
        { id: due, title: 'With a date', dueAt },
        { id: art, title: 'Art', dueAt: null },
        { id: zoo, title: 'Zoo safety', dueAt: null },
      ],
    });
  });

  it('leaves a course out once access to it has ended', async () => {
    const [ended, open] = [await give(t.db, org, someone), await give(t.db, org, someone)];
    const endsAt = (days: number, courseId: string) =>
      t.db
        .update(enrolments)
        .set({ endsAt: new Date(Date.now() + days * DAY) })
        .where(eq(enrolments.courseId, courseId));
    await endsAt(-1, ended);
    await endsAt(1, open);
    expect((await read())?.courses).toMatchObject([{ id: open }]);
  });

  it('says nothing when access to every course has ended', async () => {
    await give(t.db, org, someone);
    await t.db.update(enrolments).set({ endsAt: new Date(Date.now() - DAY) });
    expect(await read()).toBeUndefined();
  });

  it('has the day of a learning path when that is sooner', async () => {
    const course = await seedCourse(t.db, org);
    const dueAt = new Date(Date.now() + 5 * DAY);
    const path = await seedPath(t.db, org, [course]);
    await seedAssignment(t.db, org, path, { kind: 'person', userId: someone }, { dueAt });
    expect((await read())?.courses).toMatchObject([{ id: course, dueAt }]);
  });

  it('names a course once that was taken away and given back', async () => {
    const course = await give(t.db, org, someone);
    await takeAway(t.db, org, someone, course);
    await give(t.db, org, someone, course);
    expect((await read())?.courses).toMatchObject([{ id: course }]);
  });

  it('leaves out courses they had before', async () => {
    const before = await give(t.db, org, someone);
    await t.db.delete(mailQueue);
    const course = await give(t.db, org, someone);
    const ids = (await read())?.courses.map(({ id }) => id);
    expect(ids).toEqual([course]);
    expect(ids).not.toContain(before);
  });
});

describe('right before it is sent', () => {
  it('leaves out a course that was taken away', async () => {
    const [gone, stays] = [await give(t.db, org, someone), await give(t.db, org, someone)];
    const email = await taken();
    await takeAway(t.db, org, someone, gone);
    const letter = await readCourseLetter(t.db, email);
    expect(letter?.courses.map(({ id }) => id)).toEqual([stays]);
  });

  const reasons: [string, () => Promise<unknown>][] = [
    [
      'the person was deactivated',
      () =>
        t.db
          .update(users)
          .set({ status: 'deactivated', deactivatedAt: new Date() })
          .where(eq(users.id, someone)),
    ],
    ['the course was completed', () => t.db.update(enrolments).set({ completedAt: new Date() })],
    ['the course was taken away', () => t.db.update(enrolments).set({ removedAt: new Date() })],
    ['the emails were turned off', () => t.db.delete(courseEmailSettings)],
  ];
  it.each(reasons)('has nothing left to say when %s', async (_why, change) => {
    await give(t.db, org, someone);
    const email = await taken();
    await change();
    expect(await readCourseLetter(t.db, email)).toBeUndefined();
  });

  const publish = (course: string, published: boolean) =>
    t.db.update(courses).set({ published }).where(eq(courses.id, course));
  /** Every server does so each minute. */
  const nextAfterALook = async () => {
    await endOverdueEmails(t.db, [COURSE_ASSIGNED]);
    return next(t.db);
  };
  /** The next email has this course only, and there is none after it. */
  const goesOutOnce = async (course: string) => {
    const email = await nextAfterALook();
    expect((await readCourseLetter(t.db, email!))?.courses).toMatchObject([{ id: course }]);
    await emailSent(t.db, email!);
    expect(await nextAfterALook()).toBeUndefined();
  };

  it('says nothing of a course that is not published any more, until it is again', async () => {
    const course = await give(t.db, org, someone);
    const email = await taken();
    await publish(course, false);
    expect(await readCourseLetter(t.db, email)).toBeUndefined();
    await dropEmail(t.db, email);
    expect(await nextAfterALook()).toBeUndefined();
    await publish(course, true);
    await goesOutOnce(course);
  });

  it('tells of the other course now, and of that one once it is published again', async () => {
    const [gone, stays] = [await give(t.db, org, someone), await give(t.db, org, someone)];
    const email = await taken();
    await publish(gone, false);
    const letter = await readCourseLetter(t.db, email);
    expect(letter?.courses.map(({ id }) => id)).toEqual([stays]);
    await emailSent(t.db, email);
    expect(await waitingFor(t.db, someone)).toEqual([gone]);
    expect(await nextAfterALook()).toBeUndefined();
    await publish(gone, true);
    await goesOutOnce(gone);
  });

  it.each([
    ['somebody is deactivated', users, { status: 'deactivated', deactivatedAt: new Date() }],
    ['the company is closed', organisations, { closedAt: new Date() }],
  ] as const)('keeps it for a day when %s', async (_why, table, values) => {
    const course = await give(t.db, org, someone);
    const email = await taken();
    await t.db
      .update(table)
      .set(values)
      .where(eq(table.id, table === users ? someone : org));
    expect(await readCourseLetter(t.db, email)).toBeUndefined();
    await dropEmail(t.db, email);
    expect(await waitingFor(t.db, someone)).toEqual([course]);
  });
});
