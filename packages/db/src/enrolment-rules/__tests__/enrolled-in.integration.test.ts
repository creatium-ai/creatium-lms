import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  applyAll,
  enrolmentOf,
  finishCourse,
  joinGroup,
  leaveGroup,
  seedRule,
  standing,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { enrol, removeEnrolment } from '../../courses/index.js';
import * as schema from '../../schema.js';
import {
  createEnrolmentRule,
  deleteEnrolmentRule,
  dryRunEnrolmentRule,
  giveOwedCourses,
  listEnrolmentRules,
} from '../index.js';

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let first: string;
let next: string;
let userId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: null, organisationId: org, requestId: 'req-enrolled' };
  first = await seedCourse(t.db, org, { title: 'Sales basics' });
  next = await seedCourse(t.db, org, { title: 'Objections' });
  userId = await seedPerson(t.db, org, { status: 'active' });
});

const inCourse = (afterCourseId: string) =>
  ({ kind: 'course', afterCourseId, enrolled: true }) as const;
const give = (courseId = next, afterCourseId = first) =>
  createEnrolmentRule(t.db, actor, { courseId, target: inCourse(afterCourseId) });
const join = (courseId = first) => enrol(t.db, { organisationId: org, userId, courseId });
const leave = (courseId = first) =>
  removeEnrolment(t.db, { organisationId: org, userId, courseId });

describe('a rule for the people who are in a course', () => {
  it('gives the course to who is in it now, and to who joins later', async () => {
    await join();
    const later = await seedPerson(t.db, org, { status: 'active' });

    expect(await give()).toMatchObject({
      status: 'created',
      rule: { target: { ...inCourse(first), name: 'Sales basics' } },
    });
    expect(await standing(t.db, next)).toEqual([userId]);

    await enrol(t.db, { organisationId: org, userId: later, courseId: first });
    expect(await standing(t.db, next)).toEqual([userId, later].sort());
    expect(await applyAll(t.db, org)).toEqual({ enrolled: 0, restored: 0, removed: 0 });
  });

  it('is listed and recorded as such, and the other kind is not', async () => {
    await give();
    await createEnrolmentRule(t.db, actor, {
      courseId: next,
      target: { kind: 'course', afterCourseId: first },
    });
    const page = await listEnrolmentRules(t.db, { organisationId: org, courseId: next, limit: 9 });
    expect(page?.items.map(({ target }) => 'enrolled' in target)).toEqual([true, false]);
    const records = await t.db
      .select({ details: schema.auditEvents.details })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, org));
    expect(records.filter(({ details }) => details.enrolled === 'yes')).toHaveLength(1);
  });

  it('takes it from who leaves, and gives it back with the first one', async () => {
    await give();
    await join();
    await leave();
    expect(await standing(t.db, next)).toEqual([]);
    await join();
    expect(await standing(t.db, next)).toEqual([userId]);
  });

  it('keeps what was given by hand, and every completion', async () => {
    await join(next);
    const other = await seedCourse(t.db, org);
    await give();
    await give(other);
    await join();
    await finishCourse(t.db, { organisationId: org, userId, courseId: other });
    await leave();
    expect(await standing(t.db, next)).toEqual([userId]);
    const row = await enrolmentOf(t.db, userId, other);
    expect(row.removedAt).not.toBeNull();
    expect(row.completedAt).not.toBeNull();
  });

  it('goes on along a chain that begins with a group', async () => {
    const last = await seedCourse(t.db, org);
    await give();
    await give(last, next);
    const groupId = await seedGroup(t.db, org);
    await seedRule(t.db, org, first, { kind: 'group', groupId });
    await joinGroup(t.db, { organisationId: org, userId }, groupId);
    expect(await standing(t.db, last)).toEqual([userId]);
    await leaveGroup(t.db, userId, groupId);
    expect(await standing(t.db, last)).toEqual([]);
  });

  it('owes nobody anything for finishing the course', async () => {
    await give();
    await leave();
    await finishCourse(
      t.db,
      { organisationId: org, userId, courseId: first },
      { completedAt: new Date(Date.now() - 1000), removedAt: new Date() },
    );
    await giveOwedCourses(t.db, org, { all: true });
    expect(await standing(t.db, next)).toEqual([]);
  });

  it('takes the course back when it is removed', async () => {
    await join();
    const made = await give();
    const ruleId = 'rule' in made ? made.rule.id : '';
    expect(await deleteEnrolmentRule(t.db, actor, { courseId: next, ruleId })).toBe('deleted');
    expect(await standing(t.db, next)).toEqual([]);
  });

  it('is counted before it is saved', async () => {
    await join();
    const rule = { organisationId: org, courseId: next, target: inCourse(first) };
    expect(await dryRunEnrolmentRule(t.db, rule)).toMatchObject({
      people: 1,
      alreadyEnrolled: 0,
    });
    expect(await standing(t.db, next)).toEqual([]);
  });
});

describe('a circle', () => {
  it.each([true, undefined])('is refused, also with the other kind (%s)', async (enrolled) => {
    const last = await seedCourse(t.db, org);
    await give();
    await createEnrolmentRule(t.db, actor, {
      courseId: last,
      target: { kind: 'course', afterCourseId: next, ...(enrolled && { enrolled }) },
    });
    expect(await give(first, last)).toMatchObject({ status: 'circle' });
    expect(await give(first, first)).toMatchObject({ status: 'circle' });
  });
});
