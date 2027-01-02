import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deactivate } from '../../__tests__/course-seeds.js';
import { policy } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { joinListedCourse, myCatalog } from '../catalog-join.js';
import { coursesToTellOf, tellOfRequests } from '../join-notices.js';
import { answerRequests } from '../answer-requests.js';
import { readCourseRequests, takeBackRequest } from '../join-requests.js';
import { type JoinRules, readJoinRules } from '../join-rules.js';
import { saveJoinRules } from '../join-rules-save.js';
import { coursesWithFreePlaces, dropEndedRequests, fillFreePlaces } from '../waitlist.js';
import {
  asking,
  holders,
  idsOf,
  inboxOf,
  type OfferedCourse,
  offeredCourse,
  requestIds,
  requestsOf,
} from './join-seeds.js';

const { courseCatalogSettings, courseRequests, enrolments, organisations } = schema;
const MAY = policy('people');
const SELF: JoinRules = { askFirst: false, places: 1 };

let t: OpenTestDb;
let org: string;
let course: OfferedCourse;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  course = await offeredCourse(t.db, org, { places: 1 });
});

const save = (rules: JoinRules, was = SELF) =>
  saveJoinRules(t.db, course.admin, { courseId: course.courseId, ...rules, was });
const change = (values: Partial<typeof enrolments.$inferInsert>, userId: string) =>
  t.db.update(enrolments).set(values).where(eq(enrolments.userId, userId));
const fill = () => fillFreePlaces(t.db, course);

describe('a course with a number of places', () => {
  it('puts who comes when it is full on the waitlist, where they can leave it', async () => {
    const [first, second] = await asking(t.db, course, 2);
    expect(await holders(t.db, course)).toEqual([first.id]);
    expect((await myCatalog(t.db, second, { limit: 10 })).items[0]).toMatchObject({
      join: 'waitlisted',
    });
    const before = await requestsOf(t.db, course);
    expect(await joinListedCourse(t.db, second, course.courseId)).toBe('waitlisted');
    expect(await requestsOf(t.db, course)).toEqual(before);
    expect(await takeBackRequest(t.db, second, course.courseId)).toEqual({
      isIn: false,
      needsCode: false,
      way: 'waitlist',
    });
    expect((await myCatalog(t.db, second, { limit: 10 })).items[0]).toMatchObject({
      join: 'waitlist',
    });
  });

  it.each([
    ['who was removed', { removedAt: new Date() }],
    ['whose access ended', { endsAt: new Date(Date.now() - 1_000) }],
  ])('gives the place of somebody %s to who waited longest, once', async (_who, lost) => {
    const [first, second, third] = await asking(t.db, course, 3);
    expect(await fill()).toBe(0);
    await change(lost, first.id);
    expect(await coursesWithFreePlaces(t.db)).toEqual([
      { courseId: course.courseId, organisationId: org },
    ]);
    expect([await fill(), await fill()]).toEqual([1, 0]);
    expect(await holders(t.db, course)).toContain(second.id);
    expect((await requestsOf(t.db, course)).map(({ userId }) => userId)).toEqual([third.id]);
    expect(await inboxOf(t.db, second.id)).toEqual([
      { title: 'You have a place', message: 'You are now enrolled in “Customer conversations”.' },
    ]);
    expect(await coursesWithFreePlaces(t.db)).toEqual([]);
  });

  it('counts nobody who was deactivated', async () => {
    const [first, second] = await asking(t.db, course, 2);
    await deactivate(t.db, first.id);
    expect(await fill()).toBe(1);
    expect(await holders(t.db, course)).toContain(second.id);
  });

  it('gives a free place to who waits before somebody who comes now', async () => {
    const [first, second] = await asking(t.db, course, 2);
    await change({ removedAt: new Date() }, first.id);
    const [late] = await asking(t.db, course, 1);
    expect(await holders(t.db, course)).toEqual([second.id]);
    expect((await requestsOf(t.db, course)).map(({ userId }) => userId)).toEqual([late.id]);
  });

  it('gives a free place to the one who waits when they press again', async () => {
    const [first, second] = await asking(t.db, course, 2);
    await change({ removedAt: new Date() }, first.id);
    expect(await joinListedCourse(t.db, second, course.courseId)).toBe('joined');
  });

  it('gives more places at once, and takes the course from nobody when there are fewer', async () => {
    const people = await asking(t.db, course, 4);
    expect(await save({ askFirst: false, places: 3 })).toMatchObject({ places: 3, taken: 3 });
    expect(await holders(t.db, course)).toEqual(idsOf(people.slice(0, 3)));
    expect(await save({ askFirst: false, places: 2 })).toBe('changed_meanwhile');
    const fewer = await save({ askFirst: false, places: 2 }, { askFirst: false, places: 3 });
    expect(fewer).toMatchObject({ places: 2, taken: 3 });
    await save({ askFirst: false, places: null }, { askFirst: false, places: 2 });
    expect(await holders(t.db, course)).toEqual(idsOf(people));
  });

  it('keeps the rules of a course apart from other companies', async () => {
    const other = { courseId: course.courseId, organisationId: await seedOrganisation(t.db) };
    expect(await readJoinRules(t.db, other)).toBeNull();
    expect(
      await saveJoinRules(t.db, { ...course.admin, ...other }, { ...SELF, ...other, was: SELF }),
    ).toBeNull();
    expect(await fillFreePlaces(t.db, other)).toBe(0);
  });
});

describe('asking first when it is full', () => {
  const answer = async (from: 'requests' | 'waitlist', approve = true) =>
    answerRequests(t.db, course.admin, MAY, {
      courseId: course.courseId,
      ids: await requestIds(t.db, course),
      from,
      approve,
    });

  beforeEach(async () => {
    course = await offeredCourse(t.db, org, { askFirst: true, places: 1 });
  });

  it('enrolls up to the places and lets the others wait in the order they asked', async () => {
    const people = await asking(t.db, course, 3);
    expect(await answer('requests')).toMatchObject({ enrolled: 1, waitlisted: 2 });
    expect(await holders(t.db, course)).toEqual([people[0].id]);
    const seen = await readCourseRequests(t.db, course);
    expect(seen?.waitlist.people.map(({ userId }) => userId)).toEqual(
      people.slice(1).map(({ id }) => id),
    );
    expect((await inboxOf(t.db, people[1].id))[0].title).toBe('You are on the waitlist');
    await change({ removedAt: new Date() }, people[0].id);
    expect(await fill()).toBe(1);
    expect(await holders(t.db, course)).toEqual([people[1].id]);
  });

  it('lets an admin give the course to who waits although it is full', async () => {
    const people = await asking(t.db, course, 2);
    await answer('requests');
    expect(await answer('requests')).toMatchObject({ enrolled: 0, gone: 1 });
    expect(await answer('waitlist')).toMatchObject({ enrolled: 1, gone: 0 });
    expect(await holders(t.db, course)).toEqual(idsOf(people));
    expect(await readJoinRules(t.db, course)).toMatchObject({ places: 1, taken: 2 });
  });

  it('tells who is taken off the waitlist', async () => {
    const people = await asking(t.db, course, 2);
    await answer('requests');
    expect(await answer('waitlist', false)).toMatchObject({ declined: 1 });
    const inbox = await inboxOf(t.db, people[1].id);
    expect(inbox.map(({ title }) => title)).toContain('You are off the waitlist');
  });
});

describe('what the regular look does', () => {
  const tell = () => tellOfRequests(t.db, course, ['admin']);
  const toldOn = (at: unknown) =>
    t.db
      .update(courseCatalogSettings)
      .set({ requestsToldAt: at as Date })
      .where(eq(courseCatalogSettings.courseId, course.courseId));

  beforeEach(async () => {
    course = await offeredCourse(t.db, org, { askFirst: true });
  });

  it('tells admins of new requests, at most once a day for each course', async () => {
    expect(await coursesToTellOf(t.db)).toEqual([]);
    const [person] = await asking(t.db, course, 2);
    expect(await coursesToTellOf(t.db)).toHaveLength(1);
    expect([await tell(), await tell()]).toEqual([true, false]);
    await asking(t.db, course, 1);
    expect(await tell()).toBe(false);
    expect(await inboxOf(t.db, course.admin.id)).toHaveLength(1);
    expect(await inboxOf(t.db, person.id)).toEqual([]);
    await toldOn(sql`now() - interval '25 hours'`);
    expect(await tell()).toBe(true);
    // Nothing new since then, so nothing is said a day later.
    await t.db.update(courseRequests).set({ createdAt: sql`now() - interval '3 days'` });
    await toldOn(sql`now() - interval '25 hours'`);
    expect(await tell()).toBe(false);
  });

  it('tells of a request that was held up while the last notice went out', async () => {
    await asking(t.db, course, 1);
    const aDayLater = { createdAt: sql`created_at - interval '25 hours'` };
    await t.db.transaction(async (tx) => {
      const db = tx as unknown as typeof t.db;
      // The transaction starts first, and asks only after the admins were told.
      await db.execute(sql`select pg_sleep(0.02)`);
      const own = eq(courseCatalogSettings.courseId, course.courseId);
      await db
        .update(courseCatalogSettings)
        .set({ requestsToldAt: sql`clock_timestamp()` })
        .where(own);
      await asking(db, course, 1);
      await db
        .update(courseRequests)
        .set(aDayLater)
        .where(eq(courseRequests.courseId, course.courseId));
    });
    await toldOn(sql`requests_told_at - interval '25 hours'`);
    expect(await tell()).toBe(true);
  });

  it('passes over a closed company', async () => {
    await asking(t.db, course, 1);
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
    expect(await coursesToTellOf(t.db)).toEqual([]);
    expect(await tell()).toBe(false);
  });

  it('drops a request left behind by somebody who has the course', async () => {
    const [stays, gone] = await asking(t.db, course, 2);
    const key = { organisationId: org, courseId: course.courseId, userId: gone.id };
    await t.db.insert(enrolments).values(key);
    await t.db.insert(courseRequests).values(key);
    expect((await readCourseRequests(t.db, course))?.requests.total).toBe(1);
    expect(await dropEndedRequests(t.db)).toBe(true);
    expect(await dropEndedRequests(t.db)).toBe(false);
    expect((await requestsOf(t.db, course)).map(({ userId }) => userId)).toEqual([stays.id]);
  });
});
