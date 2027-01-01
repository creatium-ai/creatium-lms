import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedRule, standing } from '../../__tests__/enrolment-rules.js';
import { policy } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { answerRequests } from '../answer-requests.js';
import {
  asking,
  idsOf,
  type OfferedCourse,
  offeredCourse,
  requestIds,
  requestsOf,
} from './join-seeds.js';

const { courseGroupMembers, courseGroups, enrolments } = schema;

let t: OpenTestDb;
let org: string;
let course: OfferedCourse;
let next: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  course = await offeredCourse(t.db, org, { askFirst: true });
  next = await seedCourse(t.db, org, { title: 'The next one' });
  await seedRule(t.db, org, next, {
    kind: 'course',
    afterCourseId: course.courseId,
    onEnrolled: true,
  });
});

const approveAll = async () =>
  answerRequests(t.db, course.admin, policy('people'), {
    courseId: course.courseId,
    ids: await requestIds(t.db, course),
    from: 'requests',
    approve: true,
  });

describe('a new enrollment that ends a request and gives another course', () => {
  it('does both for people who were approved', async () => {
    const people = await asking(t.db, course, 2);
    expect(await approveAll()).toMatchObject({ enrolled: 2 });
    expect(await requestsOf(t.db, course)).toEqual([]);
    expect(await standing(t.db, next)).toEqual(idsOf(people));
  });

  it('does both for many people in one statement', async () => {
    const people = await asking(t.db, course, 3);
    const { courseId } = course;
    await t.db
      .insert(enrolments)
      .values(people.map(({ id: userId }) => ({ userId, courseId, organisationId: org })));
    expect(await requestsOf(t.db, course)).toEqual([]);
    expect(await standing(t.db, next)).toEqual(idsOf(people));
  });

  it('takes only who is removed out of the groups of the course', async () => {
    const people = await asking(t.db, course, 2);
    await approveAll();
    const place = { courseId: course.courseId, organisationId: org };
    const [group] = await t.db
      .insert(courseGroups)
      .values({ ...place, name: 'Morning' })
      .returning();
    await t.db
      .insert(courseGroupMembers)
      .values(people.map(({ id: userId }) => ({ ...place, groupId: group.id, userId })));
    await t.db
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(and(eq(enrolments.courseId, course.courseId), eq(enrolments.userId, people[0].id)));
    const left = await t.db.select().from(courseGroupMembers);
    expect(left.filter(({ groupId }) => groupId === group.id).map(({ userId }) => userId)).toEqual([
      people[1].id,
    ]);
  });
});
