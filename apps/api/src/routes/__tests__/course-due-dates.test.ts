import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CourseProgress,
  EnrolledByHand,
  Enrolment,
  EnrolmentRule,
  EnrolmentRuleSaved,
  ErrorBody,
  LaunchResponse,
  MyCourse,
  MyCourseList,
  MyLearningSummary,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, stored } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const AT = '2999-01-12T23:59:59.000Z';
const FIXED = { kind: 'fixed', at: AT };
const PAST = { kind: 'fixed', at: '2020-01-12T23:59:59.000Z' };
const NONE = { kind: 'none' };
const EVERYONE = { kind: 'organisation' };

let w: World;
let admin: Actor;
let learner: Actor;
let course: string;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['admin']);
  learner = await w.actor(['learner']);
});
afterAll(async () => {
  await w.close();
});
beforeEach(async () => {
  course = await seedCourse(w.db, w.org);
});

const errorOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;
const enrolment = (who = learner) => `/courses/${course}/enrolments/${who.id}`;
const rules = () => `/courses/${course}/enrolment-rules`;
const myCoursePath = () => `/me/courses/${course}`;
const myCourse = async (who = learner) =>
  MyCourse.parse((await who.call('get', myCoursePath())).body);
const myDue = async (who = learner) => (await myCourse(who)).dueAt;
const inReport = async (who = learner, query = '') => {
  const page = await admin.call('get', `/progress/courses/${course}/learners${query}`);
  return CourseProgress.parse(page.body).items.find(({ userId }) => userId === who.id);
};

const learnerDueState = async (who: Actor) => {
  const listed = await who.call('get', '/me/courses');
  const enrollment = MyCourseList.parse(listed.body).items.find((one) => one.course.id === course);
  const summary = await who.call('get', '/me/progress/summary');
  return {
    dueAt: enrollment?.dueAt,
    available: enrollment?.available,
    dueSoon: MyLearningSummary.parse(summary.body).dueSoon,
  };
};

describe('a due date for one person', () => {
  it('is given with the enrolment, and the person and the admin see it', async () => {
    const made = await admin.call('put', enrolment(), { due: FIXED });
    expect(made.status).toBe(200);
    expect(Enrolment.parse(made.body).ownDueAt).toBe(AT);
    expect(await myDue()).toBe(AT);
    const row = { dueAt: AT, ownDueAt: AT, byHand: true, overdue: false };
    expect(await inReport()).toMatchObject(row);
  });

  it('clears the overdue learner from the late filter after completion and keeps their due date', async () => {
    const assigned = await admin.call('put', enrolment(), { due: FIXED });
    expect(assigned.status).toBe(200);
    const { id } = Enrolment.parse(assigned.body);
    const late = '?status=late';
    expect(await inReport(learner, late)).toBeUndefined();

    // Backdate this fixture to represent an elapsed deadline without changing the system clock.
    await w.db
      .update(schema.enrolments)
      .set({ dueAt: new Date(PAST.at) })
      .where(eq(schema.enrolments.id, id));
    expect(await myDue()).toBe(PAST.at);
    expect(await inReport(learner, late)).toMatchObject({ dueAt: PAST.at, overdue: true });

    const opened = await learner.call('post', `${myCoursePath()}/launch`);
    const { attemptId } = LaunchResponse.parse(opened.body).attempt;
    const completed = await learner.call('post', `/me/attempts/${attemptId}/complete`);
    expect(completed.status).toBe(200);
    const finished = await myCourse();
    expect(finished).toMatchObject({ state: 'completed', dueAt: PAST.at });
    const kept = await stored.enrolment(w.db, id);
    expect(kept.dueAt?.toISOString()).toBe(PAST.at);
    expect(kept.completedAt?.toISOString()).toBe(finished.completedAt);
    expect(await inReport()).toMatchObject({ dueAt: PAST.at, overdue: false });
    expect(await inReport(learner, late)).toBeUndefined();
  });

  it('can be changed and taken away', async () => {
    expect((await admin.call('patch', enrolment(), { due: FIXED })).status).toBe(404);
    await admin.call('put', enrolment());
    await admin.call('patch', enrolment(), { due: FIXED });
    expect(await myDue()).toBe(AT);
    const gone = await admin.call('patch', enrolment(), { due: NONE });
    expect(Enrolment.parse(gone.body).ownDueAt).toBeNull();
    expect(await myDue()).toBeNull();
  });

  it('has to be later than now, and is a day, not a number of days', async () => {
    await admin.call('put', enrolment());
    for (const method of ['put', 'patch'] as const) {
      const res = await admin.call(method, enrolment(), { due: PAST });
      expect(res.status).toBe(400);
      expect(errorOf(res).details?.[0]?.path).toBe('body.due.at');
    }
    const days = { due: { kind: 'relative', days: 3 } };
    expect((await admin.call('patch', enrolment(), days)).status).toBe(400);
  });

  it('agrees across the learner list and admin report once a deadline has passed', async () => {
    const who = await w.actor(['learner']);
    const next = new Date();
    next.setUTCDate(next.getUTCDate() + 1);
    next.setUTCHours(23, 59, 59, 0);
    const due = { kind: 'fixed', at: next.toISOString() };
    const made = await admin.call('put', enrolment(who), { due });
    expect(made.status).toBe(200);
    const { id } = Enrolment.parse(made.body);
    expect(await myDue(who)).toBe(due.at);
    expect(await inReport(who)).toMatchObject({ dueAt: due.at, overdue: false });
    expect(await learnerDueState(who)).toEqual({ dueAt: due.at, available: true, dueSoon: 1 });

    // Make the stored deadline past due without changing the application or database clock.
    const [stored] = await w.db
      .update(schema.enrolments)
      .set({ dueAt: new Date(PAST.at) })
      .where(eq(schema.enrolments.id, id))
      .returning();
    expect(stored).toMatchObject({ dueAt: new Date(PAST.at), completedAt: null, removedAt: null });
    expect(await myDue(who)).toBe(PAST.at);
    expect(await inReport(who)).toMatchObject({ dueAt: PAST.at, overdue: true });
    expect(await learnerDueState(who)).toEqual({ dueAt: PAST.at, available: true, dueSoon: 0 });
  });

  it('is refused for a sender who saw an older one, and says which field moved', async () => {
    const moved = { kind: 'fixed', at: '2999-02-12T23:59:59.000Z' };
    await admin.call('put', enrolment(), { due: FIXED, dueWas: NONE });
    for (const method of ['put', 'patch'] as const) {
      const res = await admin.call(method, enrolment(), { due: moved, dueWas: NONE });
      expect(res.status).toBe(409);
      expect(errorOf(res)).toMatchObject({ code: 'conflict', details: [{ path: 'body.dueWas' }] });
    }
    expect(await myDue()).toBe(AT);
    const seen = { kind: 'fixed', at: '2999-01-12T23:59:59+00:00' };
    expect((await admin.call('patch', enrolment(), { due: moved, dueWas: seen })).status).toBe(200);
    expect(await myDue()).toBe(moved.at);
  });

  it('takes a repeat of a change that is saved already', async () => {
    const change = { due: FIXED, dueWas: NONE };
    expect((await admin.call('put', enrolment(), change)).status).toBe(200);
    expect((await admin.call('patch', enrolment(), change)).status).toBe(200);
    const again = await admin.call('put', enrolment(), change);
    expect(EnrolledByHand.parse(again.body).changed).toBe(false);
  });

  it.each([
    ['without a due date to save', { dueWas: NONE }],
    ['with an end of access only', { dueWas: NONE, endsAt: AT, endsAtWas: null }],
    ['as a number of days', { due: FIXED, dueWas: { kind: 'relative', days: 3 } }],
  ])('refuses the due date the sender saw %s', async (_case, body) => {
    await admin.call('put', enrolment());
    for (const method of ['put', 'patch'] as const) {
      expect((await admin.call(method, enrolment(), body)).status).toBe(400);
    }
  });

  it('is not for someone only a rule enrolls', async () => {
    await admin.call('post', rules(), { target: EVERYONE });
    expect((await admin.call('patch', enrolment(), { due: FIXED })).status).toBe(409);
    expect((await learner.call('patch', enrolment(), { due: FIXED })).status).toBe(403);
  });
});

describe('a due date for a rule', () => {
  const save = (due?: object) => admin.call('post', rules(), { target: EVERYONE, due });

  it('is saved with the rule, and another one for the same people is a conflict', async () => {
    const made = await save(FIXED);
    expect(made.status).toBe(201);
    expect(EnrolmentRuleSaved.parse(made.body).due).toEqual(FIXED);
    expect(await myDue()).toBe(AT);
    expect((await save(FIXED)).status).toBe(200);
    expect((await save()).status).toBe(200);
    expect((await save(NONE)).status).toBe(409);
  });

  it('can be changed and taken away', async () => {
    const { id } = EnrolmentRuleSaved.parse((await save()).body);
    const days = { kind: 'relative', days: 14 };
    const changed = await admin.call('patch', `${rules()}/${id}`, { due: days });
    expect(EnrolmentRule.parse(changed.body).due).toEqual(days);
    expect(await myDue()).not.toBeNull();
    await admin.call('patch', `${rules()}/${id}`, { due: NONE });
    expect(await myDue()).toBeNull();
  });

  it('is refused for a sender who saw an older one, and says which field moved', async () => {
    const { id } = EnrolmentRuleSaved.parse((await save()).body);
    const change = (body: object) => admin.call('patch', `${rules()}/${id}`, body);
    expect((await change({ due: FIXED, dueWas: NONE })).status).toBe(200);
    expect((await change({ due: FIXED, dueWas: NONE })).status).toBe(200);
    const res = await change({ due: { kind: 'relative', days: 14 }, dueWas: NONE });
    expect(res.status).toBe(409);
    expect(errorOf(res)).toMatchObject({ code: 'conflict', details: [{ path: 'body.dueWas' }] });
    expect(await myDue()).toBe(AT);
    expect((await change({ due: NONE, dueWas: FIXED })).status).toBe(200);
  });

  it('refuses a date that has passed, a rule of another course, and a learner', async () => {
    expect((await save(PAST)).status).toBe(400);
    const { id } = EnrolmentRuleSaved.parse((await save()).body);
    expect((await admin.call('patch', `${rules()}/${id}`, { due: PAST })).status).toBe(400);
    expect((await learner.call('patch', `${rules()}/${id}`, { due: NONE })).status).toBe(403);
    course = await seedCourse(w.db, w.org);
    expect((await admin.call('patch', `${rules()}/${id}`, { due: NONE })).status).toBe(404);
  });
});
