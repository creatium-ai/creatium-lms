import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import {
  finishCourse,
  joinGroup,
  leaveGroup,
  standing,
  withoutTriggers,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { dbNow, hoursFrom } from '../../__tests__/learning-paths.js';
import { auditAbout } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrol, findMyCourse } from '../../courses/index.js';
import { type DueValues } from '../../learning-paths/types.js';
import { enrolmentRuleCoverage, enrolmentRules } from '../../schema.js';
import {
  changeRuleDue,
  createEnrolmentRule,
  dryRunEnrolmentRule,
  giveCoursesAfter,
  giveOwedCourses,
  type RuleTarget,
} from '../index.js';

let t: OpenTestDb;
let org: string;
let courseId: string;
let first: string;
let userId: string;
let now: Date;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  courseId = await seedCourse(t.db, org);
  first = await seedCourse(t.db, org);
  userId = await person();
  now = await dbNow(t.db);
});

const person = () => seedPerson(t.db, org, { status: 'active' });
const after = (afterCourseId = first): RuleTarget => ({ kind: 'course', afterCourseId });
const who = (courseId: string, learner = userId) => ({
  organisationId: org,
  courseId,
  userId: learner,
});
const fixed = (hours: number): DueValues => ({
  kind: 'fixed',
  at: hoursFrom(now, hours).toISOString(),
});
const week = { kind: 'relative', days: 7 } as const;
const save = (target: RuleTarget, due?: DueValues, destination = courseId) =>
  createEnrolmentRule(t.db, unnamed(org), { courseId: destination, target, due });
const preview = (target: RuleTarget) =>
  dryRunEnrolmentRule(t.db, { organisationId: org, courseId, target });
const repair = () => giveOwedCourses(t.db, org, { all: true });

async function assign(target: RuleTarget, due?: DueValues, destination?: string) {
  const result = await save(target, due, destination);
  if (result.status !== 'created') {
    throw new Error(result.status);
  }
  return result.rule.id;
}

it('recognizes a retried assignment after its original deadline has passed', async () => {
  const target = after();
  const id = await assign(target, fixed(24));
  // The original request succeeded yesterday, but its answer was lost.
  const dueAt = hoursFrom(now, -24);
  await t.db.update(enrolmentRules).set({ dueAt }).where(eq(enrolmentRules.id, id));
  expect(await save(target, fixed(-24))).toMatchObject({
    status: 'exists',
    rule: { id, due: fixed(-24) },
  });
  expect(await auditAbout(t.db, courseId)).toHaveLength(1);
});

it('reports a different assignment when an expired request conflicts with a newer deadline', async () => {
  const target = after();
  await assign(target, week);
  expect(await save(target, fixed(-24))).toEqual({ status: 'differs' });
  expect(await preview(target)).toMatchObject({ assigned: { due: week } });
});

it('previews each prerequisite with its own deadline even when both lead to the same course', async () => {
  const second = await seedCourse(t.db, org);
  await assign(after(), week);
  await assign(after(second), fixed(48));
  await finishCourse(t.db, who(second));
  expect(await preview(after())).toMatchObject({ people: 0, assigned: { due: week } });
  expect(await preview(after(second))).toMatchObject({ people: 1, assigned: { due: fixed(48) } });
});

it('counts a completion at the exact time of removal and grants the course during recovery', async () => {
  await assign(after());
  await finishCourse(t.db, who(first), { completedAt: now, removedAt: now });
  expect(await preview(after())).toMatchObject({ people: 1, alreadyEnrolled: 0 });
  expect(await repair()).toEqual({ status: 'applied', given: 1 });
  expect(await standing(t.db, courseId)).toEqual([userId]);
});

it('immediately gives every follow-up but counts only newly granted courses', async () => {
  const other = await seedCourse(t.db, org);
  const held = await seedCourse(t.db, org);
  await enrol(t.db, who(held));
  for (const id of [courseId, held, other]) {
    await assign(after(), undefined, id);
  }
  await finishCourse(t.db, who(first));
  expect(await giveCoursesAfter(t.db, who(first))).toEqual({ status: 'applied', given: 2 });
  for (const id of [courseId, held, other]) {
    expect(await standing(t.db, id)).toEqual([userId]);
  }
});

it('recovers different missed courses for different people without crossing their assignments', async () => {
  const other = await seedCourse(t.db, org);
  const second = await seedCourse(t.db, org);
  const colleague = await person();
  await assign(after());
  await assign(after(second), undefined, other);
  await finishCourse(t.db, who(first));
  await finishCourse(t.db, who(second, colleague));
  expect(await repair()).toEqual({ status: 'applied', given: 2 });
  expect(await standing(t.db, courseId)).toEqual([userId]);
  expect(await standing(t.db, other)).toEqual([colleague]);
});

it('recovers a missed fixed deadline even when another rule already gives the learner a due date', async () => {
  await assign({ kind: 'organisation' }, week);
  await assign(after(), fixed(48));
  await finishCourse(t.db, who(first));
  expect(await repair()).toEqual({ status: 'applied', given: 0 });
  expect(await findMyCourse(t.db, who(courseId))).toMatchObject({
    status: 'found',
    course: { dueAt: hoursFrom(now, 48) },
  });
});

it('keeps the original countdown from a second rule when the earlier deadline is cleared', async () => {
  const everyone = await assign({ kind: 'organisation' }, week);
  const since = hoursFrom(now, -72);
  await t.db
    .update(enrolmentRuleCoverage)
    .set({ since })
    .where(eq(enrolmentRuleCoverage.ruleId, everyone));
  await finishCourse(t.db, who(first));
  const ruleId = await assign(after(), fixed(24));
  const mine = () => findMyCourse(t.db, who(courseId));
  expect(await mine()).toMatchObject({ course: { dueAt: hoursFrom(now, 24) } });
  await changeRuleDue(t.db, unnamed(org), { courseId, ruleId, due: { kind: 'none' } });
  expect(await mine()).toMatchObject({ course: { dueAt: hoursFrom(since, 7 * 24) } });
});

it('removes and records a missed group departure when the same deadline is saved again', async () => {
  const groupId = await seedGroup(t.db, org);
  await joinGroup(t.db, { organisationId: org, userId }, groupId);
  const ruleId = await assign({ kind: 'group', groupId }, week);
  await withoutTriggers(t.db, async () => {
    await leaveGroup(t.db, userId, groupId);
  });
  expect(await standing(t.db, courseId)).toEqual([userId]);
  await changeRuleDue(t.db, unnamed(org), { courseId, ruleId, due: week });
  expect(await findMyCourse(t.db, who(courseId))).toEqual({ status: 'not_enrolled' });
  expect(await auditAbout(t.db, courseId)).toContainEqual(
    expect.objectContaining({
      action: 'enrolment_rule.due_changed',
      details: { ruleId, kind: 'group', due: 'relative' },
    }),
  );
});
