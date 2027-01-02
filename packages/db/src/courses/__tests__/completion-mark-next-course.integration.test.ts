import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import {
  dropRule,
  enrolmentOf,
  finishCourse,
  seedRule,
  standing,
} from '../../__tests__/enrolment-rules.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { companiesOwedCourses } from '../../enrolment-rules/index.js';
import { enrolments } from '../../schema.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { enrol, removeEnrolment } from '../enrolments.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

// Longer ago than the day the look of every minute goes back.
const MARK = { day: '2026-03-02', reason: 'Attended the class on site' };

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let who: SeededEnrolment;
let next: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: null, organisationId: org, requestId: null };
  who = await seedEnrolment(t.db, org);
  next = await seedCourse(t.db, org);
  await seedRule(t.db, org, next, { kind: 'course', afterCourseId: who.courseId });
});

const mark = (day = MARK.day) => markComplete(t.db, actor, { ...who, ...MARK, day });
const takeBack = () => takeBackMark(t.db, actor, who);

async function finish() {
  const launched = await launchCourse(t.db, who);
  const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
  expect(await confirmCompletion(t.db, { ...who, attemptId })).toMatchObject({ status: 'ok' });
}

describe('marking a course as completed that another one comes after', () => {
  it('gives the next one in the same step, also for a day long ago', async () => {
    expect(await mark()).toMatchObject({ status: 'marked', given: 1 });
    expect(await standing(t.db, next)).toEqual([who.userId]);
    expect(await companiesOwedCourses(t.db, { all: true })).not.toContain(org);
  });

  it('gives it once, also when the mark is changed', async () => {
    await mark();
    expect(await mark()).toMatchObject({ changed: false, given: 0 });
    expect(await mark('2026-03-03')).toMatchObject({ changed: true, given: 0 });
  });

  it('gives nothing when it is refused', async () => {
    expect(await mark('9999-01-01')).toEqual({ status: 'day_to_come' });
    expect(await standing(t.db, next)).toEqual([]);
  });
});

describe('taking the mark back', () => {
  it('takes away the next one, which nothing else gives, and a new mark gives it again', async () => {
    await mark();
    expect(await takeBack()).toMatchObject({ status: 'taken_back' });
    expect(await standing(t.db, next)).toEqual([]);
    expect(await enrolmentOf(t.db, who.userId, next)).toMatchObject({
      removedAt: expect.any(Date) as Date,
    });
    expect(await mark()).toMatchObject({ given: 1 });
    expect(await standing(t.db, next)).toEqual([who.userId]);
  });

  it('takes both away from someone who is off the course, once they are enrolled again', async () => {
    const target = { ...who, organisationId: org };
    await mark();
    await removeEnrolment(t.db, target);
    expect(await takeBack()).toEqual({ status: 'not_enrolled' });
    expect(await standing(t.db, next)).toEqual([who.userId]);

    await enrol(t.db, target);
    expect(await takeBack()).toMatchObject({ status: 'taken_back' });
    expect(await removeEnrolment(t.db, target)).toMatchObject({ status: 'removed' });
    expect(await standing(t.db, next)).toEqual([]);
  });

  it('leaves the next one to someone who finished that one', async () => {
    await mark();
    await finishCourse(t.db, { organisationId: org, userId: who.userId, courseId: next });
    await takeBack();
    expect(await standing(t.db, next)).toEqual([who.userId]);
  });

  it('takes the course itself from someone who kept it only for the mark', async () => {
    const rule = await seedRule(t.db, org, who.courseId, { kind: 'organisation' });
    await t.db.update(enrolments).set({ byHand: false }).where(eq(enrolments.id, who.id));
    await mark();
    await dropRule(t.db, rule);
    expect(await standing(t.db, who.courseId)).toEqual([who.userId]);

    expect(await takeBack()).toMatchObject({
      status: 'taken_back',
      enrolment: { completedAt: null, removedAt: expect.any(Date) as Date },
    });
    expect(await standing(t.db, who.courseId)).toEqual([]);
    expect(await standing(t.db, next)).toEqual([]);
  });

  it('leaves it to someone who finished the first one themselves', async () => {
    await mark();
    await finish();
    await takeBack();
    expect(await standing(t.db, next)).toEqual([who.userId]);
  });

  it('leaves it to someone who was enrolled in it by hand', async () => {
    await enrol(t.db, { organisationId: org, courseId: next, userId: who.userId });
    await mark();
    await takeBack();
    expect(await standing(t.db, next)).toEqual([who.userId]);
  });
});
