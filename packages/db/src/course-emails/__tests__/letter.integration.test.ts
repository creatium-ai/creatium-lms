import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { openTestDb, seedPerson, type OpenTestDb } from '../../__tests__/test-db.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { type TakenEmail } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { readCourseLetter } from '../letter.js';
import { companyWithEmails, give, next, takeAway, tenMinutesLater } from './world.js';

const { courseEmailSettings, enrolments, mailQueue, organisations, users } = schema;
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
});
