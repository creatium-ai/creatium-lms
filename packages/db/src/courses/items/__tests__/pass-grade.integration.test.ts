import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { finishedAt, setHidden } from '../../../__tests__/course-item-seeds.js';
import { seedCourse, stored } from '../../../__tests__/course-seeds.js';
import { seedRule, standing } from '../../../__tests__/enrolment-rules.js';
import { judgeByAverage, seedGraded } from '../../../__tests__/pass-grade-seeds.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
} from '../../../__tests__/renewal-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { scoreFor } from '../../../__tests__/lti-lesson-seeds.js';
import { type LearningEvent } from '../../events.js';
import { recordLtiScore } from '../../../lti/index.js';
import { courses, ltiLineItems, ltiSubjects } from '../../../schema.js';
import { seedAssignment } from '../../hand-ins/__tests__/assignment-seeds.js';
import { markComplete, takeBackMark } from '../../completion-mark.js';

const MARK = { day: '2026-03-02', reason: 'Attended the class on site' };
const LATER = { gradingProgress: 'PendingManual' };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  judgeByAverage();
});

const actor = () => ({ organisationId: org, id: null, requestId: null });
const isFinished = async ({ who }: { who: { id: string } }) =>
  (await finishedAt(t.db, who.id)) !== null;

describe('a course with a pass grade', () => {
  it('is completed by its lessons only once the grade is high enough', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await graded.score(0, 9);
    await graded.score(1, 4);
    expect(await isFinished(graded)).toBe(false);
    await graded.score(1, 5);
    expect(await isFinished(graded)).toBe(true);
  });

  it('is completed by a good grade only once every lesson is done', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await graded.score(0, 9);
    await graded.score(1, 9, { completed: false, activityProgress: 'Submitted' });
    expect(await isFinished(graded)).toBe(false);
    await graded.score(1, 9);
    expect(await isFinished(graded)).toBe(true);
  });

  it('waits for a score that comes after the lesson was done, and says so once', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await graded.score(0, 9);
    await graded.score(1, 9, LATER);
    expect(await isFinished(graded)).toBe(false);

    const [line] = await t.db
      .select()
      .from(ltiLineItems)
      .where(eq(ltiLineItems.itemId, graded.who.items[1]));
    const [person] = await t.db
      .select()
      .from(ltiSubjects)
      .where(eq(ltiSubjects.userId, graded.who.userId));
    const events: LearningEvent[] = [];
    for (const minutes of [1, 2]) {
      const timestamp = new Date(Date.now() + minutes * 60_000).toISOString();
      const names = { lineItemId: line.id, subject: person.subject };
      const record = scoreFor(names, { scoreGiven: 9, timestamp });
      await recordLtiScore(t.db, graded.who, record, (seen) => void events.push(...seen));
    }
    expect(events.map(({ type }) => type)).toEqual(['course_completed']);
    expect(await isFinished(graded)).toBe(true);
  });

  it('keeps a completion when the rule comes later, or a score goes down', async () => {
    const graded = await seedGraded(t.db, org);
    await graded.score(0, 1);
    await graded.score(1, 1);
    const before = await finishedAt(t.db, graded.who.id);
    expect(before).not.toBeNull();
    await graded.rules({ passPercent: 90 });
    await graded.score(1, 0);
    expect(await finishedAt(t.db, graded.who.id)).toEqual(before);
  });

  it('is completed by a trainer all the same, and by nothing once that is taken back', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await graded.score(0, 1);
    await graded.score(1, 1);
    expect(await markComplete(t.db, actor(), { ...graded.who, ...MARK })).toMatchObject({
      status: 'marked',
    });
    expect(await isFinished(graded)).toBe(true);
    await takeBackMark(t.db, actor(), graded.who);
    expect(await isFinished(graded)).toBe(false);
  });

  it.each([{ passPercent: 40 }, {}])(
    'finishes whom %o no longer keeps from it, with the course after it',
    async (rules) => {
      const graded = await seedGraded(t.db, org, 70);
      const next = await seedCourse(t.db, org);
      const after = { kind: 'course' as const, afterCourseId: graded.who.courseId };
      await seedRule(t.db, org, next, after);
      await graded.score(0, 5);
      await graded.score(1, 5);
      await graded.rules({ passPercent: 60 });
      expect(await isFinished(graded)).toBe(false);
      await graded.rules(rules);
      expect(await isFinished(graded)).toBe(true);
      expect(await standing(t.db, next)).toEqual([graded.who.userId]);
    },
  );

  it('leaves the scores and the course’s own attempt open while it waits', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await graded.score(0, 5);
    await graded.score(1, 5);
    const all = await stored.attemptsOf(t.db, graded.who.id);
    const own = all.find(({ itemId }) => itemId === null);
    expect(own).toMatchObject({ progress: 1, completedAt: null });
  });

  it('waits for neither a hidden lesson nor its score', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await setHidden(t.db, graded.who.items[1]);
    await graded.score(0, 6);
    expect(await isFinished(graded)).toBe(false);
    await graded.score(0, 7);
    expect(await isFinished(graded)).toBe(true);
  });
});

describe('a certificate of a course with a pass grade', () => {
  it('comes with a late pass, and not with the lessons', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await giveCertificates(t.db, graded.who);
    await graded.score(0, 9);
    await graded.score(1, 9, LATER);
    expect(await awardsOf(t.db, graded.who)).toEqual([]);
    await graded.score(1, 9);
    expect(await awardsOf(t.db, graded.who)).toHaveLength(1);
  });

  it('is renewed by new scores alone, and the one from before stays', async () => {
    const graded = await seedGraded(t.db, org, 70);
    await giveCertificates(t.db, graded.who);
    await graded.score(0, 9);
    await graded.score(1, 9);
    await expiresIn(t.db, graded.who, 20);
    const first = await finishedAt(t.db, graded.who.id);
    const before = await awardsOf(t.db, graded.who);
    expect(await renew(t.db, graded.who)).toMatchObject({ status: 'started' });

    await graded.openAgain();
    expect(await graded.score(0, 9)).toBe('recorded');
    expect(await graded.score(1, 4)).toBe('recorded');
    expect(await renewalsOf(t.db, graded.who)).toMatchObject([{ finishedAt: null }]);
    expect(await awardsOf(t.db, graded.who)).toEqual(before);
    await graded.score(1, 5);
    expect(await renewalsOf(t.db, graded.who)).toMatchObject([{ finishedAt: expect.any(Date) }]);
    expect(await awardsOf(t.db, graded.who)).toHaveLength(2);
    expect((await awardsOf(t.db, graded.who)).filter((one) => one.withdrawnAt)).toEqual([]);
    expect(await finishedAt(t.db, graded.who.id)).toEqual(first);
  });
});

describe('a pass grade with an assignment', () => {
  const answer = (decision: 'accept' | 'revise', score: number | null) => ({
    decision,
    comment: 'Add an ending.',
    score,
  });
  async function handingIn() {
    const work = await seedAssignment(t.db, org);
    await t.db
      .update(courses)
      .set({ gradesEnabled: true, gradePassPercent: 70 })
      .where(eq(courses.id, work.courseId));
    return work;
  }

  it('waits for the review, and is reached by the score a trainer gives', async () => {
    const work = await handingIn();
    const first = await work.handedIn();
    expect(await isFinished({ who: work })).toBe(false);
    await work.review(first, answer('revise', 95));
    expect(await isFinished({ who: work })).toBe(false);
    await work.review(await work.handedIn('Better'), answer('accept', 70));
    expect(await isFinished({ who: work })).toBe(true);
  });

  it.each([69, null])('is not reached by work accepted with %s', async (score) => {
    const work = await handingIn();
    await work.review(await work.handedIn(), answer('accept', score));
    expect(await isFinished({ who: work })).toBe(false);
  });
});
