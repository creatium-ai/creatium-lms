import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { leaveUnit, setStatus } from '../../__tests__/enrolment-rules.js';
import { unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedPerson, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import { markComplete, takeBackMark } from '../../courses/completion-mark.js';
import * as schema from '../../schema.js';
import { readFinishedLetter, readManagerLetter } from '../index.js';
import { dayOf, finishedTeam, lastWeek, type FinishedTeam } from './finished.js';
import { monday } from './managers.js';

const { courses, courseCertificateSettings, mailQueue, organisations, roleAssignments, users } =
  schema;
let t: OpenTestDb;
let w: FinishedTeam;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  w = await finishedTeam(t.db);
  await name(w.someone, 'Mina');
});

const name = (id: string, displayName: string | null) =>
  t.db.update(users).set({ displayName }).where(eq(users.id, id));
const member = async (displayName: string | null, title = 'Safety', unit = w.unit) => {
  const id = await seedPerson(t.db, w.org, { displayName, status: 'active' });
  await w.join(id, unit);
  await w.finish(id, title);
  return id;
};
const read = async () => readFinishedLetter(t.db, await w.take());
/** Each person with the days of their courses. */
const daysOf = (letter: Awaited<ReturnType<typeof read>>) =>
  letter?.people.map(({ courses: done }) => done.map(({ day }) => day));
const hand = (day: string) => ({
  ...{ courseId: w.course, userId: w.someone, day },
  reason: 'Paper record',
});

it('names who finished which course on which day, by name, of all teams of the manager', async () => {
  const { org, unit, manager, join, role } = w;
  const below = await seedUnit(t.db, org, { parentId: unit });
  const outside = await seedUnit(t.db, org);
  await member('Out of scope', 'Safety', outside);
  await role(manager, 'auditor', outside);
  await join(manager);
  await w.finish(manager, 'My course');
  await member(null);
  const ada = await member('ada', 'Safety', below);
  await join(ada);
  await w.finish(ada, 'Art', lastWeek(6, 23));
  await w.finish(ada, 'Older', lastWeek(-3));
  await w.give(ada, 'Not finished');
  const weekOf = dayOf(monday(1));
  const tuesday = dayOf(lastWeek(1));
  const letter = await read();
  expect(letter).toMatchObject({ total: 3, company: { slug: null } });
  expect(letter?.people).toEqual([
    {
      ...{ name: 'ada', moreCourses: 0, weekOf },
      courses: [
        { title: 'Safety', day: tuesday },
        { title: 'Art', day: dayOf(lastWeek(6)) },
      ],
    },
    { name: 'Mina', courses: [{ title: 'First aid', day: tuesday }], moreCourses: 0, weekOf },
    { name: null, courses: [{ title: 'Safety', day: tuesday }], moreCourses: 0, weekOf },
  ]);
});

it('counts all people and courses, and names the first 20 and 5', async () => {
  for (let n = 1; n <= 21; n += 1) {
    await member('Lee');
  }
  const first = await member('Abe');
  for (let n = 1; n <= 6; n += 1) {
    await w.finish(first, `Course ${n}`, lastWeek(2));
  }
  const letter = await read();
  expect(letter?.total).toBe(23);
  expect(letter?.people).toHaveLength(20);
  expect(letter?.people[0]).toMatchObject({ name: 'Abe', moreCourses: 2 });
  expect(letter?.people[0].courses.map(({ title }) => title)).toEqual([
    ...['Safety', 'Course 1', 'Course 2', 'Course 3', 'Course 4'],
  ]);
});

it('shows a course marked by hand once, on the day that was chosen', async () => {
  await w.change({ completedAt: null });
  const day = dayOf(lastWeek(3));
  await markComplete(t.db, unnamed(w.org), hand(day));
  expect(daysOf(await read())).toEqual([[day]]);
});

it('goes by the chosen day where that is another day in UTC', async () => {
  const sunday = dayOf(lastWeek(6));
  const mark = { completedReason: 'Paper record', completedDay: sunday };
  await w.change({ ...mark, completedAt: monday() });
  const email = await w.take();
  expect(daysOf(await readFinishedLetter(t.db, email))).toEqual([[sunday]]);
  await w.change({ completedDay: dayOf(monday()), completedAt: lastWeek(6, 23) });
  expect(await readFinishedLetter(t.db, email)).toBeUndefined();
});

it('leaves out a mark that was taken back before sending', async () => {
  await w.change({ completedAt: null });
  const mark = hand(dayOf(lastWeek(3)));
  await t.db
    .insert(courseCertificateSettings)
    .values({ courseId: w.course, organisationId: w.org, enabled: true });
  await markComplete(t.db, unnamed(w.org), mark);
  const email = await w.take();
  await takeBackMark(t.db, unnamed(w.org), { courseId: w.course, userId: w.someone });
  expect(await readFinishedLetter(t.db, email)).toBeUndefined();
});

it('shows a renewal once, on the day of the renewal', async () => {
  await w.change({ completedAt: lastWeek(-400) });
  await w.renew(lastWeek(-400));
  await w.renew(lastWeek(2));
  await w.renew(lastWeek(4), new Date());
  expect(daysOf(await read())).toEqual([[dayOf(lastWeek(2))]]);
});

it('shows a course once when its certificate says the same', async () => {
  await w.renew(lastWeek(1));
  expect(daysOf(await read())).toEqual([[dayOf(lastWeek(1))]]);
});

it('uses the week in UTC in a database of another time zone', async () => {
  await w.change({ completedAt: new Date(+monday() - 1) });
  await t.db.execute(sql`set time zone 'Pacific/Kiritimati'`);
  try {
    expect(daysOf(await read())).toEqual([[dayOf(lastWeek(6))]]);
  } finally {
    await t.db.execute(sql`reset time zone`);
  }
});

it('keeps each claim with its company, its manager and its own kind', async () => {
  const email = await w.take();
  const other = await finishedTeam(t.db);
  const { org: organisationId, manager: userId } = other;
  expect(await readFinishedLetter(t.db, { ...email, organisationId })).toBeUndefined();
  expect(await readFinishedLetter(t.db, { ...email, userId })).toBeUndefined();
  await w.settings({ managersSince: monday(2) });
  expect(await readManagerLetter(t.db, email)).toBeUndefined();
  expect((await readFinishedLetter(t.db, email))?.total).toBe(1);
});

const past = new Date(Date.now() - 1000);
const changeRole = (values: Partial<typeof roleAssignments.$inferInsert>) =>
  t.db.update(roleAssignments).set(values).where(eq(roleAssignments.userId, w.manager));
const changes: [string, () => Promise<unknown>][] = [
  ['the manager lost the role', () => changeRole({ role: 'author' })],
  ['the manager was deactivated', () => setStatus(t.db, w.manager, 'deactivated')],
  ['the person left the team', () => leaveUnit(t.db, w.someone, w.unit)],
  ['the person was deactivated', () => setStatus(t.db, w.someone, 'deactivated')],
  ['the course was taken from them', () => w.change({ removedAt: past })],
  [
    'the course was deleted',
    () =>
      t.db
        .update(courses)
        .set({ published: false, deletedAt: past })
        .where(eq(courses.id, w.course)),
  ],
  [
    'the company closed',
    () => t.db.update(organisations).set({ closedAt: past }).where(eq(organisations.id, w.org)),
  ],
  ['the emails are off', () => w.settings({ completionsSince: null })],
  ['all reminders are off', () => w.settings({ enabled: false })],
  [
    'the week ended',
    () => t.db.update(mailQueue).set({ key: `team_finished ${w.manager} ${dayOf(monday(1))}` }),
  ],
];
it.each(changes)('sends nothing when %s', async (_why, change) => {
  const email = await w.take();
  await change();
  expect(await readFinishedLetter(t.db, email)).toBeUndefined();
});
