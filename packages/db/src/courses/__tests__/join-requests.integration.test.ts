import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deactivate } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { listNotifications, myNotifications } from '../../notifications/read.js';
import * as schema from '../../schema.js';
import { joinListedCourse, myCatalog } from '../catalog-join.js';
import { saveCatalogSetting } from '../catalog-settings.js';
import { deleteCourse } from '../delete.js';
import { answerRequests } from '../answer-requests.js';
import { tellOfRequests } from '../join-notices.js';
import { readAskedCourses, readCourseRequests, takeBackRequest } from '../join-requests.js';
import { saveJoinRules } from '../join-rules-save.js';
import {
  asking,
  holders,
  idsOf,
  inboxOf,
  learner,
  type OfferedCourse,
  offeredCourse,
  requestIds,
  requestsOf,
} from './join-seeds.js';

const { auditEvents, courses, enrolments } = schema;
const MAY = policy('people');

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
  course = await offeredCourse(t.db, org, { askFirst: true });
});

const answer = async (approve: boolean, more: { reason?: string; ids?: string[] } = {}) =>
  answerRequests(t.db, course.admin, MAY, {
    courseId: course.courseId,
    ids: await requestIds(t.db, course),
    from: 'requests',
    approve,
    ...more,
  });
const offerTo = async (person: { id: string }) =>
  (await myCatalog(t.db, { ...person, organisationId: org }, { limit: 10 })).items[0];
const audited = (action: string) =>
  t.db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.organisationId, org), eq(auditEvents.action, action)));

describe('asking for a course', () => {
  it('keeps one request, gives nothing yet, and can be taken back', async () => {
    const person = await learner(t.db, org);
    expect(await offerTo(person)).toMatchObject({ join: 'ask' });
    const ask = () => joinListedCourse(t.db, person, course.courseId);
    expect([await ask(), await ask()]).toEqual(['requested', 'requested']);
    expect(await requestsOf(t.db, course)).toHaveLength(1);
    expect(await holders(t.db, course)).toEqual([]);
    expect(await offerTo(person)).toMatchObject({ join: 'requested' });
    expect(await takeBackRequest(t.db, person, course.courseId)).toEqual({
      isIn: false,
      needsCode: false,
      way: 'ask',
    });
    expect(await requestsOf(t.db, course)).toEqual([]);
  });

  it('shows who asked, those who came first before the others, to their own company only', async () => {
    const people = await asking(t.db, course, 2);
    const seen = await readCourseRequests(t.db, course);
    expect(seen?.requests.total).toBe(2);
    expect(seen?.requests.people.map(({ userId }) => userId)).toEqual(people.map(({ id }) => id));
    expect(seen?.waitlist).toEqual({ total: 0, people: [] });
    const elsewhere = await seedOrganisation(t.db);
    expect(await readCourseRequests(t.db, { ...course, organisationId: elsewhere })).toBeNull();
    const stranger = await learner(t.db, elsewhere);
    expect(await joinListedCourse(t.db, stranger, course.courseId)).toBe('unavailable');
    await takeBackRequest(t.db, { ...people[0], organisationId: elsewhere }, course.courseId);
    expect(await requestsOf(t.db, course)).toHaveLength(2);
  });
});

describe('answering requests', () => {
  it('enrolls who is approved, records who said yes, and tells them', async () => {
    const people = await asking(t.db, course, 2);
    expect(await answer(true)).toEqual({ enrolled: 2, waitlisted: 0, declined: 0, gone: 0 });
    expect(await holders(t.db, course)).toEqual(idsOf(people));
    expect(await requestsOf(t.db, course)).toEqual([]);
    const added = await audited('enrolment.added');
    expect(added.map(({ actorId }) => actorId)).toEqual([course.admin.id, course.admin.id]);
    expect(await inboxOf(t.db, people[0].id)).toEqual([
      {
        title: 'You are enrolled',
        message: 'Your request for “Customer conversations” was approved.',
      },
    ]);
    // What the LMS sends by itself is not among what admins sent.
    expect(JSON.stringify(await listNotifications(t.db, org, { limit: 20 }))).not.toContain(
      'You are enrolled',
    );
  });

  it('enrolls once when the same request is answered again', async () => {
    const [person] = await asking(t.db, course, 1);
    const ids = await requestIds(t.db, course);
    await answer(true, { ids });
    const none = { enrolled: 0, waitlisted: 0, declined: 0, gone: 1 };
    expect(await answer(true, { ids })).toEqual(none);
    expect(await answer(false, { ids })).toEqual(none);
    expect(await holders(t.db, course)).toEqual([person.id]);
    expect(await inboxOf(t.db, person.id)).toHaveLength(1);
  });

  it('declines with the reason, after which the person may ask again', async () => {
    const [person] = await asking(t.db, course, 1);
    const reason = 'This one is for new people.';
    expect(await answer(false, { reason })).toMatchObject({ declined: 1 });
    expect(await holders(t.db, course)).toEqual([]);
    expect((await inboxOf(t.db, person.id))[0].message).toBe(
      `Your request for “Customer conversations” was declined. ${reason}`,
    );
    const [declined] = await audited('enrolment.declined');
    expect(declined).toMatchObject({ targetId: person.id });
    expect(JSON.stringify(declined)).not.toContain(reason);
    expect(await joinListedCourse(t.db, person, course.courseId)).toBe('requested');
  });

  it('cuts a long name between two emoji, so the whole text fits in a notification', async () => {
    const title = '😀'.repeat(100);
    await t.db.update(courses).set({ title }).where(eq(courses.id, course.courseId));
    const [person] = await asking(t.db, course, 1);
    await answer(false, { reason: 'r'.repeat(160) });
    const [{ message }] = await inboxOf(t.db, person.id);
    expect(message.length).toBeLessThanOrEqual(300);
    expect(message).toContain(`“${'😀'.repeat(39)}…”`);
  });

  it('records who changed the settings, and who was approved while the course was full', async () => {
    const [, second] = await asking(t.db, course, 2);
    const was = { askFirst: true, places: null };
    await saveJoinRules(t.db, course.admin, { ...course, askFirst: true, places: 1, was });
    expect(await answer(true)).toMatchObject({ enrolled: 1, waitlisted: 1 });
    const by = { actorId: course.admin.id };
    const settings = { ...by, targetId: course.courseId, details: { changed: ['joining'] } };
    expect(await audited('course.updated')).toContainEqual(expect.objectContaining(settings));
    expect(await audited('enrolment.waitlisted')).toMatchObject([{ ...by, targetId: second.id }]);
  });

  it('is refused to who may not enroll people, and leaves other companies alone', async () => {
    await asking(t.db, course, 1);
    const ids = await requestIds(t.db, course);
    const request = { courseId: course.courseId, ids, from: 'requests', approve: true } as const;
    const manager = await seedActor(t.db, org, 'manager');
    expect(await answerRequests(t.db, manager, MAY, request)).toBe('not_allowed');
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
    expect(await answerRequests(t.db, other, MAY, request)).toBe('not_found');
    const second = await offeredCourse(t.db, org, { askFirst: true });
    expect(
      await answerRequests(t.db, course.admin, MAY, { ...request, courseId: second.courseId }),
    ).toMatchObject({ enrolled: 0, gone: 1 });
    expect(await requestsOf(t.db, course)).toHaveLength(1);
  });

  it('fits a notification, however long the name of the course is', async () => {
    await t.db
      .update(courses)
      .set({ title: 'x'.repeat(200) })
      .where(eq(courses.id, course.courseId));
    await asking(t.db, course, 1);
    expect(await answer(false, { reason: 'y'.repeat(160) })).toMatchObject({ declined: 1 });
  });
});

describe('where somebody has to say yes', () => {
  const asked = (limit = 3, organisationId = org) =>
    readAskedCourses(t.db, { organisationId, limit });

  it('names each course with its requests, whoever waits longest first', async () => {
    expect(await asked()).toEqual({ courses: [], more: 0 });
    const later = await offeredCourse(t.db, org, { askFirst: true });
    const last = await offeredCourse(t.db, org, { askFirst: true });
    await asking(t.db, course, 1);
    await asking(t.db, later, 2);
    await asking(t.db, last, 1);
    await asking(t.db, course, 1);
    const title = 'Customer conversations';
    const [first, second] = [
      { id: course.courseId, title, requests: 2 },
      { id: later.courseId, title, requests: 2 },
    ];
    expect(await asked(2)).toEqual({ courses: [first, second], more: 1 });
    expect(await asked(3, await seedOrganisation(t.db))).toEqual({ courses: [], more: 0 });
    await answer(true);
    expect((await asked()).courses.map(({ id }) => id)).toEqual([later.courseId, last.courseId]);
  });

  it('leaves out who waits for a place, as nobody has to say yes to them', async () => {
    const full = await offeredCourse(t.db, org, { askFirst: false, places: 1 });
    await asking(t.db, full, 2);
    expect((await readCourseRequests(t.db, full))?.waitlist.total).toBe(1);
    expect(await asked()).toEqual({ courses: [], more: 0 });
  });

  it('is what the message in the inbox of an admin leads to', async () => {
    await asking(t.db, course, 1);
    await tellOfRequests(t.db, course, ['admin']);
    const read = async (answersRequests?: boolean) =>
      (await myNotifications(t.db, { ...course.admin, answersRequests }, { limit: 5 }))[0];
    expect(await read(true)).toMatchObject({ requestsOf: course.courseId });
    // Not enrolled, so there is no course to open either.
    expect(await read(true)).not.toHaveProperty('courseId');
    expect(await read(false)).not.toHaveProperty('requestsOf');
    expect(await read()).not.toHaveProperty('requestsOf');
    await deleteCourse(t.db, course.admin, course.courseId);
    expect(await read(true)).not.toHaveProperty('requestsOf');
  });

  it('is nothing that the message about an answer leads to', async () => {
    const [person] = await asking(t.db, course, 1);
    await answer(false);
    const reader = { ...person, answersRequests: true };
    const [told] = await myNotifications(t.db, reader, { limit: 5 });
    expect(told.title).toBe('Request declined');
    expect(told).not.toHaveProperty('requestsOf');
  });
});

describe('a request ends', () => {
  const ends: [string, (person: { id: string }) => Promise<unknown>][] = [
    ['when the person is deactivated', ({ id }) => deactivate(t.db, id)],
    [
      'when the course is unpublished',
      () => t.db.update(courses).set({ published: false }).where(eq(courses.id, course.courseId)),
    ],
    ['when the course is deleted', () => deleteCourse(t.db, course.admin, course.courseId)],
    [
      'when the course is not offered any more',
      () =>
        saveCatalogSetting(t.db, course.admin, {
          courseId: course.courseId,
          enabled: false,
          was: true,
        }),
    ],
    [
      'when the person gets the course another way',
      ({ id }) =>
        t.db
          .insert(enrolments)
          .values({ organisationId: org, userId: id, courseId: course.courseId }),
    ],
  ];
  it.each(ends)('%s', async (_when, end) => {
    const [person] = await asking(t.db, course, 1);
    const ids = await requestIds(t.db, course);
    await end(person);
    expect(await requestsOf(t.db, course)).toEqual([]);
    const late = await answer(true, { ids });
    expect(late === 'not_found' || (typeof late === 'object' && late.gone === 1)).toBe(true);
    expect(await inboxOf(t.db, person.id)).toEqual([]);
  });

  it('stays when people can join by themselves again, and joining takes it away', async () => {
    const [person] = await asking(t.db, course, 1);
    const was = { askFirst: true, places: null };
    await saveJoinRules(t.db, course.admin, { ...course, askFirst: false, places: null, was });
    expect(await requestsOf(t.db, course)).toHaveLength(1);
    expect(await offerTo(person)).not.toHaveProperty('join');
    expect(await joinListedCourse(t.db, person, course.courseId)).toBe('joined');
    expect(await requestsOf(t.db, course)).toEqual([]);
  });
});
