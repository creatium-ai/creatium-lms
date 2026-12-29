import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { leaveUnit, moveUnit, setStatus } from '../../__tests__/enrolment-rules.js';
import { dropAssignment } from '../../__tests__/learning-paths.js';
import { openTestDb, seedPerson, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { readManagerLetter } from '../index.js';
import { monday, team, type Team } from './managers.js';
import { endOfDay, moveDue, pathAsks } from './world.js';

const { courses, enrolments, enrolmentRules, enrolmentRuleCoverage, mailQueue } = schema;
const { organisations, roleAssignments, users } = schema;
let t: OpenTestDb;
let w: Team;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  w = await team(t.db);
});

const member = async (displayName: string, days: number, unit = w.unit) => {
  const id = await seedPerson(t.db, w.org, { displayName, status: 'active' });
  await w.join(id, unit);
  await w.give(id, 'Safety', days);
  return id;
};

const firstAid = (daysLate: number) => ({
  name: null,
  courses: [{ title: 'First aid', daysLate }],
  moreCourses: 0,
});
const changeEnrolment = (values: Partial<typeof enrolments.$inferInsert>) =>
  t.db.update(enrolments).set(values).where(eq(enrolments.courseId, w.course));
const changeRole = (values: Partial<typeof roleAssignments.$inferInsert>) =>
  t.db.update(roleAssignments).set(values).where(eq(roleAssignments.userId, w.manager));
const unpublish = (deletedAt: Date | null) =>
  t.db.update(courses).set({ published: false, deletedAt }).where(eq(courses.id, w.course));

it('combines all teams and those below, without widening the role or repeating people', async () => {
  const { org, unit, manager, join, role } = w;
  const below = await seedUnit(t.db, org, { parentId: unit });
  const second = await seedUnit(t.db, org);
  const outside = await seedUnit(t.db, org);
  await role(manager, 'manager', second);
  await role(manager, 'admin');
  await role(manager, 'auditor', outside);
  await member('Out of scope', 99, outside);
  await join(manager);
  await w.give(manager, 'My course', 90);
  await member('Jo', 20, below);
  await member('Morgan', 25, second);
  const alex = await member('Alex', 40, second);
  await join(alex, unit);
  await join(alex, unit, 'hr');
  await w.give(alex, 'Art', 2);
  await w.give(alex, 'Later', -5);
  const letter = await readManagerLetter(t.db, await w.take());
  expect(letter?.total).toBe(4);
  expect(letter?.people).toEqual([
    {
      name: 'Alex',
      courses: [
        { title: 'Safety', daysLate: 40 },
        { title: 'Art', daysLate: 2 },
      ],
      moreCourses: 0,
    },
    firstAid(30),
    { name: 'Morgan', courses: [{ title: 'Safety', daysLate: 25 }], moreCourses: 0 },
    { name: 'Jo', courses: [{ title: 'Safety', daysLate: 20 }], moreCourses: 0 },
  ]);
});

it('uses the role, people, names, address and courses as they are at send time', async () => {
  const { org, manager, unit, someone } = w;
  const email = await w.take();
  await leaveUnit(t.db, someone, unit);
  const other = await seedUnit(t.db, org);
  await w.role(manager, 'manager', other);
  await member('New member', 12, other);
  const to = 'new@example.test';
  await t.db.update(users).set({ email: to, displayName: 'New name' }).where(eq(users.id, manager));
  await t.db
    .update(organisations)
    .set({ name: 'Oak', slug: 'oak' })
    .where(eq(organisations.id, org));
  expect(await readManagerLetter(t.db, email)).toEqual({
    to,
    name: 'New name',
    company: { name: 'Oak', slug: 'oak' },
    total: 1,
    people: [{ name: 'New member', courses: [{ title: 'Safety', daysLate: 12 }], moreCourses: 0 }],
  });
});

it('keeps a claim within its company and manager', async () => {
  const email = await w.take();
  const other = await team(t.db);
  expect(await readManagerLetter(t.db, { ...email, organisationId: other.org })).toBeUndefined();
  expect(await readManagerLetter(t.db, { ...email, userId: other.manager })).toBeUndefined();
});

it('counts people, even with identical names, and names the first 20', async () => {
  for (let days = 1; days <= 21; days++) {
    const person = await member('Lee', days);
    await w.give(person, 'Art', 1);
  }
  const letter = await readManagerLetter(t.db, await w.take());
  expect(letter?.total).toBe(22);
  expect(letter?.people).toHaveLength(20);
  expect(letter?.people.at(-1)?.courses).toEqual([
    { title: 'Safety', daysLate: 3 },
    { title: 'Art', daysLate: 1 },
  ]);
});

it('names the five courses of a person that are the most days late, and counts the others', async () => {
  for (const days of [3, 9, 1, 7, 5, 8]) {
    await w.give(w.someone, `Course ${days}`, days);
  }
  const letter = await readManagerLetter(t.db, await w.take());
  expect(letter?.total).toBe(1);
  expect(letter?.people[0].courses.map(({ daysLate }) => daysLate)).toEqual([30, 9, 8, 7, 5]);
  expect(letter?.people[0].moreCourses).toBe(2);
});

it('uses the earlier date from a rule, even with a later date by hand', async () => {
  const { org, someone, course } = w;
  await moveDue(t.db, someone, course, 10);
  const [rule] = await t.db
    .insert(enrolmentRules)
    .values({ organisationId: org, kind: 'unit', orgUnitId: w.unit, courseId: course, dueDays: 4 })
    .returning();
  await t.db
    .update(enrolmentRuleCoverage)
    .set({ since: endOfDay(-10) })
    .where(eq(enrolmentRuleCoverage.ruleId, rule.id));
  expect((await readManagerLetter(t.db, await w.take()))?.people).toEqual([firstAid(6)]);
});

it('uses the earliest path date in UTC even after learner reminders stop', async () => {
  const email = await w.take();
  const course = { org: w.org, userId: w.someone, courseId: w.course };
  await moveDue(t.db, w.someone, w.course, 5);
  await pathAsks(t.db, course, -3);
  await pathAsks(t.db, course, -15);
  await t.db.execute(sql`set time zone 'Pacific/Kiritimati'`);
  try {
    expect((await readManagerLetter(t.db, email))?.people).toEqual([firstAid(15)]);
  } finally {
    await t.db.execute(sql`reset time zone`);
  }
});

it('counts a course due only through a path until the assignment is removed', async () => {
  await changeEnrolment({ dueAt: null });
  const course = { org: w.org, userId: w.someone, courseId: w.course };
  const assignment = await pathAsks(t.db, course, -9);
  const email = await w.take();
  expect((await readManagerLetter(t.db, email))?.people).toEqual([firstAid(9)]);
  await dropAssignment(t.db, assignment);
  expect(await readManagerLetter(t.db, email)).toBeUndefined();
});

it('sees a subtree move out between taking and sending', async () => {
  const parent = await seedUnit(t.db, w.org);
  await moveUnit(t.db, w.unit, parent);
  await changeRole({ orgUnitId: parent });
  const email = await w.take();
  await moveUnit(t.db, w.unit, null);
  expect(await readManagerLetter(t.db, email)).toBeUndefined();
});

const past = new Date(Date.now() - 1000);
const lastWeek = () => `team_late ${w.manager} ${monday(1).toISOString().slice(0, 10)}`;
const changes: [string, () => Promise<unknown>][] = [
  ['the manager lost the role', () => changeRole({ role: 'author' })],
  ['the role is now company-wide', () => changeRole({ orgUnitId: null })],
  ['the manager was deactivated', () => setStatus(t.db, w.manager, 'deactivated')],
  ['the person was deactivated', () => setStatus(t.db, w.someone, 'deactivated')],
  [
    'the company closed',
    () => t.db.update(organisations).set({ closedAt: past }).where(eq(organisations.id, w.org)),
  ],
  ['reminders are off', () => w.settings({ enabled: false })],
  ['manager emails are off', () => w.settings({ managersSince: null })],
  [
    'manager emails restarted midweek',
    () => w.settings({ managersSince: new Date(monday().getTime() + 1) }),
  ],
  ['the course was completed', () => changeEnrolment({ completedAt: past })],
  ['the course was lost', () => changeEnrolment({ removedAt: past })],
  ['access ended', () => changeEnrolment({ endsAt: past })],
  ['the due date was taken away', () => changeEnrolment({ dueAt: null })],
  ['the due date is later', () => changeEnrolment({ dueAt: endOfDay(1) })],
  ['the course is unpublished', () => unpublish(null)],
  ['the course was deleted', () => unpublish(past)],
  ['the week ended', () => t.db.update(mailQueue).set({ key: lastWeek() })],
  ['the claim no longer stands', () => t.db.delete(mailQueue)],
];
it.each(changes)('sends nothing when %s', async (_why, change) => {
  const email = await w.take();
  await change();
  expect(await readManagerLetter(t.db, email)).toBeUndefined();
});
