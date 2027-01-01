import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { createEnrolmentRule } from '../../enrolment-rules/index.js';
import { type PeopleActor } from '../../people/types.js';
import { auditEvents, enrolments, groupMembers, groups } from '../../schema.js';
import { type PersonAndCourse } from '../assign-file.js';
import { changeByList, handCourses } from '../enrolment-list.js';
import { keepFromLists } from '../given-by-list.js';

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
let pair: PersonAndCourse;
beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'admin');
  pair = {
    userId: await seedPerson(t.db, org, { status: 'active' }),
    courseId: await seedCourse(t.db, org),
  };
});
afterAll(() => t.close());

const change = (give: PersonAndCourse[], take: PersonAndCourse[], by = admin) =>
  changeByList(t.db, by, policy('people'), async () => ({
    give: give.map((one) => ({ ...one, dueAt: null, endsAt: null, endIsNew: false })),
    take,
  }));
const held = async () =>
  (await t.db.select().from(enrolments).where(eq(enrolments.userId, pair.userId)))[0];

it('leaves a course that a rule gives too, and only takes away the part of the list', async () => {
  await change([pair], []);
  const [group] = await t.db
    .insert(groups)
    .values({ organisationId: org, name: 'Crew' })
    .returning({ id: groups.id });
  await t.db
    .insert(groupMembers)
    .values({ organisationId: org, groupId: group.id, userId: pair.userId });
  await createEnrolmentRule(t.db, admin, {
    courseId: pair.courseId,
    target: { kind: 'group', groupId: group.id },
  });
  expect(await handCourses(t.db, org, [pair])).toEqual([{ ...pair, byList: true, keptBy: 'rule' }]);
  expect(await change([], [pair])).toEqual({ status: 'assigned' });
  expect(await held()).toMatchObject({ byHand: false, removedAt: null });
});

it('leaves no course that only follows one it takes away in the same list', async () => {
  const next = { ...pair, courseId: await seedCourse(t.db, org) };
  await createEnrolmentRule(t.db, admin, {
    courseId: next.courseId,
    target: { kind: 'course', afterCourseId: pair.courseId, enrolled: true },
  });
  await change([pair, next], []);
  // By itself, the rule keeps it: the course it follows stays.
  expect(await handCourses(t.db, org, [next])).toMatchObject([{ keptBy: 'rule' }]);
  const both = await handCourses(t.db, org, [pair, next]);
  expect(both.map(({ byList, keptBy }) => [byList, keptBy])).toEqual([
    [true, null],
    [true, null],
  ]);
  expect(await change([], [pair, next])).toEqual({ status: 'assigned' });
  const rows = await t.db.select().from(enrolments).where(eq(enrolments.userId, pair.userId));
  expect(rows.filter(({ removedAt }) => removedAt === null)).toEqual([]);
});

it('records the due date of a course that an admin keeps from lists, if it has one', async () => {
  const undated = { ...pair, courseId: await seedCourse(t.db, org) };
  await change([pair, undated], []);
  await t.db
    .update(enrolments)
    .set({ dueAt: new Date('2030-03-01T12:00:00Z') })
    .where(and(eq(enrolments.userId, pair.userId), eq(enrolments.courseId, pair.courseId)));
  await t.db.transaction((tx) => keepFromLists(tx, admin, [pair, undated]));
  const added = await t.db
    .select({ details: auditEvents.details })
    .from(auditEvents)
    .where(and(eq(auditEvents.targetId, pair.userId), eq(auditEvents.action, 'enrolment.added')));
  const byAdmin = added.map(({ details }) => details).filter((details) => !details?.givenBy);
  expect(byAdmin).toHaveLength(2);
  expect(byAdmin).toContainEqual({ courseId: pair.courseId, due: 'fixed' });
  expect(byAdmin).toContainEqual({ courseId: undated.courseId });
});

it('changes nothing at all when one course to take away is not there', async () => {
  const courseId = await seedCourse(t.db, org);
  expect(await change([pair], [{ ...pair, courseId }])).toEqual({ status: 'changed_since' });
  expect(await held()).toBeUndefined();
});

it('reaches nobody of another company', async () => {
  await change([pair], []);
  const other = await seedOrganisation(t.db);
  const stranger = await seedActor(t.db, other, 'admin');
  expect(await change([], [pair], stranger)).toEqual({ status: 'changed_since' });
  expect(await handCourses(t.db, other, [pair])).toMatchObject([{ byList: false }]);
  expect(await held()).toMatchObject({ removedAt: null });
});
