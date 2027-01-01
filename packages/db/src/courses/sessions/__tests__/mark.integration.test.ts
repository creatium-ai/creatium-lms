import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { enrolmentOf, seedRule } from '../../../__tests__/enrolment-rules.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import { giveCoursesAfter } from '../../../enrolment-rules/after-course.js';
import * as schema from '../../../schema.js';
import { markComplete } from '../../completion-mark.js';
import { launchItem } from '../../items/launch.js';
import { confirmCompletion } from '../../progress.js';
import { listSessionPeople } from '../index.js';
import { seedSession, type SeededSession } from './world.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

const attemptOf = async (id: string) =>
  (await t.db.select().from(schema.attempts).where(eq(schema.attempts.id, id)))[0];
const ownAttempt = async (enrolmentId: string) =>
  (
    await t.db
      .select()
      .from(schema.attempts)
      .where(and(eq(schema.attempts.enrolmentId, enrolmentId), isNull(schema.attempts.itemId)))
  )[0];

/** One person with a place on a date that has begun. */
async function began(s: SeededSession, who = s.first) {
  const dateId = await s.date();
  await who.choose(dateId);
  await s.begin(dateId);
  const { id: signUpId } = await s.signUpOf(who.attemptId, dateId);
  return { dateId, signUpId };
}

/** Does the other lesson, a link that is done when the learner says so. */
async function doLink(s: SeededSession) {
  const who = { organisationId: org, userId: s.userId };
  const opened = await launchItem(t.db, { ...who, courseId: s.courseId, itemId: s.items[1] });
  if (opened.status !== 'launched') {
    throw new Error(opened.status);
  }
  await confirmCompletion(t.db, { ...who, attemptId: opened.attempt.id });
}

describe('present', () => {
  it('completes the lesson, and the course with its last one', async () => {
    const s = await seedSession(t.db, org);
    const { dateId, signUpId } = await began(s);
    expect(await s.mark(dateId, { signUpId, mark: 'present' })).toMatchObject({
      status: 'saved',
      marked: 1,
      events: [{ type: 'lesson_completed', itemId: s.itemId }, { type: 'course_completed' }],
    });
    expect(await finishedAt(t.db, s.id)).toEqual(expect.any(Date));
  });

  it('is not what absent and excused do', async () => {
    const s = await seedSession(t.db, org);
    const { dateId, signUpId } = await began(s);
    for (const mark of ['absent', 'excused'] as const) {
      expect(await s.mark(dateId, { signUpId, mark })).toMatchObject({ marked: 1, events: [] });
      expect((await attemptOf(s.first.attemptId)).completedAt).toBeNull();
    }
  });

  it('of everyone leaves alone whom somebody marked, and who waits', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ places: 3 });
    const people = [s.first, await s.another(), await s.another(), await s.another()];
    for (const person of people) {
      await person.choose(dateId, true);
    }
    await s.begin(dateId);
    const { id: signUpId } = await s.signUpOf(s.first.attemptId, dateId);
    await s.mark(dateId, { signUpId, mark: 'absent' });
    expect(await s.mark(dateId, { mark: 'present' })).toMatchObject({ marked: 2 });
    expect(await s.mark(dateId, { mark: 'present' })).toMatchObject({ marked: 0 });
    const { items } = await listSessionPeople(t.db, {
      scope: s.scope,
      courseId: s.courseId,
      dateId,
      limit: 50,
    });
    expect(items.map(({ signUp }) => [signUp.state, signUp.mark])).toEqual([
      ['going', 'absent'],
      ['going', 'present'],
      ['going', 'present'],
      ['waiting', null],
    ]);
  });

  it('comes no earlier than an hour before the start', async () => {
    const s = await seedSession(t.db, org);
    const dateId = await s.date({ inHours: 2 });
    await s.first.choose(dateId);
    const { id: signUpId } = await s.signUpOf(s.first.attemptId, dateId);
    expect(await s.mark(dateId, { signUpId, mark: 'present' })).toEqual({ status: 'too_early' });
    expect(await s.mark(dateId, { mark: 'present' })).toEqual({ status: 'too_early' });
  });
});

describe('a mark that is taken back', () => {
  it('takes the completion of the lesson and the course along', async () => {
    const s = await seedSession(t.db, org, ['Read first']);
    await doLink(s);
    const { dateId, signUpId } = await began(s);
    await s.mark(dateId, { signUpId, mark: 'present' });
    expect(await finishedAt(t.db, s.id)).toEqual(expect.any(Date));
    await s.mark(dateId, { signUpId, mark: 'absent' });
    expect(await attemptOf(s.first.attemptId)).toMatchObject({ completedAt: null, progress: 0 });
    expect(await ownAttempt(s.id)).toMatchObject({ completedAt: null, progress: 0.5 });
    expect(await finishedAt(t.db, s.id)).toBeNull();
  });

  it('and is given again completes the lesson again', async () => {
    const s = await seedSession(t.db, org);
    const { dateId, signUpId } = await began(s);
    await s.mark(dateId, { signUpId, mark: 'present' });
    await s.mark(dateId, { signUpId, mark: null });
    expect(await s.mark(dateId, { signUpId, mark: 'present' })).toMatchObject({
      events: [{ type: 'lesson_completed' }, { type: 'course_completed' }],
    });
  });

  it('leaves a course that another lesson finished', async () => {
    const s = await seedSession(t.db, org, ['Read after']);
    const { dateId, signUpId } = await began(s);
    await s.mark(dateId, { signUpId, mark: 'present' });
    await doLink(s);
    const done = await finishedAt(t.db, s.id);
    await s.mark(dateId, { signUpId, mark: 'absent' });
    expect((await attemptOf(s.first.attemptId)).completedAt).toBeNull();
    expect(await finishedAt(t.db, s.id)).toEqual(done);
  });

  it('leaves the lesson done when they were there on another date', async () => {
    const s = await seedSession(t.db, org);
    const one = await began(s);
    const other = await began(s);
    await s.mark(one.dateId, { signUpId: one.signUpId, mark: 'present' });
    await s.mark(other.dateId, { signUpId: other.signUpId, mark: 'present' });
    await s.mark(one.dateId, { signUpId: one.signUpId, mark: 'absent' });
    expect((await attemptOf(s.first.attemptId)).completedAt).toEqual(expect.any(Date));
    // Now it is this one that gave it.
    await s.mark(other.dateId, { signUpId: other.signUpId, mark: null });
    expect((await attemptOf(s.first.attemptId)).completedAt).toBeNull();
    expect(await finishedAt(t.db, s.id)).toBeNull();
  });

  it('leaves a course that somebody marked as completed by hand', async () => {
    const s = await seedSession(t.db, org);
    const { dateId, signUpId } = await began(s);
    await markComplete(t.db, unnamed(org), {
      courseId: s.courseId,
      userId: s.userId,
      day: '2026-12-30',
      reason: 'Did it before',
    });
    const done = await finishedAt(t.db, s.id);
    await s.mark(dateId, { signUpId, mark: 'present' });
    await s.mark(dateId, { signUpId, mark: null });
    expect(await finishedAt(t.db, s.id)).toEqual(done);
    expect((await ownAttempt(s.id)).completedAt).toBeNull();
  });

  it('withdraws the certificate and the next course', async () => {
    const s = await seedSession(t.db, org);
    await t.db
      .insert(schema.courseCertificateSettings)
      .values({ organisationId: org, courseId: s.courseId, enabled: true });
    const next = await seedCourse(t.db, org);
    await seedRule(t.db, org, next, { kind: 'course', afterCourseId: s.courseId });
    const { dateId, signUpId } = await began(s);
    await s.mark(dateId, { signUpId, mark: 'present' });
    await giveCoursesAfter(t.db, { organisationId: org, userId: s.userId, courseId: s.courseId });
    const awards = () =>
      t.db
        .select()
        .from(schema.courseCertificates)
        .where(eq(schema.courseCertificates.enrolmentId, s.id));
    expect(await awards()).toMatchObject([{ withdrawnAt: null }]);
    expect(await enrolmentOf(t.db, s.userId, next)).toMatchObject({ removedAt: null });
    await s.mark(dateId, { signUpId, mark: 'absent' });
    expect(await awards()).toMatchObject([{ withdrawnAt: expect.any(Date) }]);
    expect((await enrolmentOf(t.db, s.userId, next)).removedAt).toEqual(expect.any(Date));
  });
});

describe('who may mark', () => {
  it('is nobody for themselves', async () => {
    const s = await seedSession(t.db, org);
    const { dateId, signUpId } = await began(s);
    const by = s.userId;
    expect(await s.mark(dateId, { signUpId, mark: 'present' }, { by })).toEqual({ status: 'own' });
    expect(await s.mark(dateId, { mark: 'present' }, { by })).toMatchObject({ marked: 0 });
  });

  it('is nobody of another team or company', async () => {
    const s = await seedSession(t.db, org);
    const { dateId, signUpId } = await began(s);
    const [team, other] = [await seedUnit(t.db, org), await seedUnit(t.db, org)];
    await t.db
      .insert(schema.orgUnitMembers)
      .values({ organisationId: org, orgUnitId: team, userId: s.userId });
    const answer = { signUpId, mark: 'present' } as const;
    const stranger = { organisationId: await seedOrganisation(t.db), units: 'all' as const };
    for (const over of [{ organisationId: org, units: [other] }, stranger]) {
      expect(await s.mark(dateId, answer, { over })).toEqual({ status: 'not_found' });
      const list = { scope: over, courseId: s.courseId, dateId, limit: 50 };
      expect((await listSessionPeople(t.db, list)).items).toEqual([]);
    }
    const over = { organisationId: org, units: [team] };
    expect(await s.mark(dateId, answer, { over })).toMatchObject({ marked: 1 });
  });
});

it('records each mark for the person, and a press that changes nothing not at all', async () => {
  const s = await seedSession(t.db, org);
  const { dateId, signUpId } = await began(s);
  await s.mark(dateId, { signUpId, mark: 'present' });
  await s.mark(dateId, { signUpId, mark: 'present' });
  await s.mark(dateId, { signUpId, mark: null });
  const events = await t.db
    .select({ details: schema.auditEvents.details })
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.action, 'enrolment.attendance_marked'));
  const own = events.filter(({ details }) => details?.courseId === s.courseId);
  expect(own.map(({ details }) => details?.mark).sort()).toEqual(['none', 'present']);
});
