import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deactivate } from '../../__tests__/course-seeds.js';
import { policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import * as schema from '../../schema.js';
import { joinListedCourse } from '../catalog-join.js';
import { saveCatalogSetting } from '../catalog-settings.js';
import { answerRequests } from '../answer-requests.js';
import { takeBackRequest } from '../join-requests.js';
import { saveJoinRules } from '../join-rules-save.js';
import { fillFreePlaces } from '../waitlist.js';
import {
  asking,
  holders,
  inboxOf,
  learner,
  type OfferedCourse,
  offeredCourse,
  requestIds,
  requestsOf,
} from './join-seeds.js';

const url = process.env.TEST_POSTGRES_URL;
const MAY = policy('people');
const { courses, enrolments } = schema;

describe.runIf(url)('two things at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'course_places');
    db = real.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await real.close();
  });

  const approve = (on: TestDb, course: OfferedCourse, ids: string[], yes = true) =>
    answerRequests(on, course.admin, MAY, {
      courseId: course.courseId,
      ids,
      from: 'requests',
      approve: yes,
    });
  const removed = (course: OfferedCourse) =>
    db
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(eq(enrolments.courseId, course.courseId));

  it('give one last place to one of many', async () => {
    const course = await offeredCourse(db, org, { places: 1 });
    const people = await Promise.all(Array.from({ length: 8 }, () => learner(db, org)));
    const results = await Promise.all(
      people.map((person) => joinListedCourse(db, person, course.courseId)),
    );
    expect(results.filter((result) => result === 'joined')).toHaveLength(1);
    expect(await holders(db, course)).toHaveLength(1);
    expect(await requestsOf(db, course)).toHaveLength(7);
  });

  it('give one free place to the first who waits, once, and tell them once', async () => {
    const course = await offeredCourse(db, org, { places: 1 });
    const [, second] = await asking(db, course, 4);
    await removed(course);
    const given = await Promise.all(Array.from({ length: 6 }, () => fillFreePlaces(db, course)));
    expect(given.reduce((sum, one) => sum + one, 0)).toBe(1);
    expect(await holders(db, course)).toEqual([second.id]);
    expect(await inboxOf(db, second.id)).toHaveLength(1);
  });

  it('give a place to who waits and not to who joins while it gets free', async () => {
    const course = await offeredCourse(db, org, { places: 1 });
    const [, waits] = await asking(db, course, 2);
    const comes = await learner(db, org);
    const was = { askFirst: false, places: 1 };
    const more = (other: TestDb) =>
      saveJoinRules(partOf(other), course.admin, { ...course, ...was, places: 2, was });
    const join = () => joinListedCourse(db, comes, course.courseId);
    expect(await whileChanging(real, more, join)).toBe('waitlisted');
    expect(await holders(db, course)).toContain(waits.id);
  });

  it('enroll once when two admins approve the same request', async () => {
    const course = await offeredCourse(db, org, { askFirst: true });
    const [person] = await asking(db, course, 1);
    const ids = await requestIds(db, course);
    const second = await whileChanging(
      real,
      (other) => approve(partOf(other), course, ids),
      () => approve(db, course, ids),
    );
    expect(second).toMatchObject({ enrolled: 0, gone: 1 });
    expect(await inboxOf(db, person.id)).toHaveLength(1);
  });

  it('keep the first answer when one approves and another declines', async () => {
    const course = await offeredCourse(db, org, { askFirst: true });
    const [person] = await asking(db, course, 1);
    const ids = await requestIds(db, course);
    const second = await whileChanging(
      real,
      (other) => approve(partOf(other), course, ids, false),
      () => approve(db, course, ids),
    );
    expect(second).toMatchObject({ enrolled: 0, gone: 1 });
    expect(await holders(db, course)).toEqual([]);
    expect((await inboxOf(db, person.id)).map(({ title }) => title)).toEqual(['Request declined']);
  });

  it('give nothing to who takes the request back as it is approved', async () => {
    const course = await offeredCourse(db, org, { askFirst: true });
    const [person] = await asking(db, course, 1);
    const ids = await requestIds(db, course);
    const late = await whileChanging(
      real,
      (other) => takeBackRequest(partOf(other), person, course.courseId),
      () => approve(db, course, ids),
    );
    expect(late).toMatchObject({ enrolled: 0, gone: 1 });
    expect(await holders(db, course)).toEqual([]);
  });

  it('give nothing to who is deactivated as a place gets free', async () => {
    const course = await offeredCourse(db, org, { places: 1 });
    const [, second, third] = await asking(db, course, 3);
    await removed(course);
    await whileChanging(
      real,
      (other) => deactivate(other, second.id),
      () => fillFreePlaces(db, course),
    );
    await fillFreePlaces(db, course);
    expect(await holders(db, course)).toEqual([third.id]);
  });

  const closing: [string, (other: TestDb, course: OfferedCourse) => Promise<unknown>][] = [
    [
      'is unpublished',
      (other, { courseId }) =>
        other.update(courses).set({ published: false }).where(eq(courses.id, courseId)),
    ],
    [
      'is not offered any more',
      (other, { courseId, admin }) =>
        saveCatalogSetting(partOf(other), admin, { courseId, enabled: false, was: true }),
    ],
  ];
  it.each(closing)('leave no request when the course %s', async (_what, close) => {
    const course = await offeredCourse(db, org, { askFirst: true });
    const person = await learner(db, org);
    const late = await whileChanging(
      real,
      (other) => close(other, course),
      () => joinListedCourse(db, person, course.courseId),
    );
    expect(late).toBe('unavailable');
    expect(await requestsOf(db, course)).toEqual([]);
  });
});
