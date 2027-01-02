import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  finishedAt,
  hideItem,
  seedInModules,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { stored } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import {
  attempts,
  auditEvents,
  courseCertificates,
  courseCertificateSettings,
  courses,
  lessonMarks,
} from '../../schema.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { removeByHand } from '../enrol-by-hand.js';
import { launchItem } from '../items/launch.js';
import { markLesson, unmarkLesson } from '../items/lesson-mark.js';
import { findMyOutline } from '../items/outline.js';
import { lessonHistory } from '../lesson-history.js';
import { lessonReport } from '../lesson-report.js';
import { listCourseLearners } from '../lists.js';
import { readMySummary } from '../my-summary.js';
import { listPersonCourses } from '../person-courses.js';
import { confirmCompletion } from '../progress.js';

const REASON = 'Attended the class on site';

let t: OpenTestDb;
let org: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
});

const two = () => seedInModules(t.db, org, [{ title: 'Intro' }, { title: 'Practice' }]);
const mark = (who: InModules, itemId: string, reason = REASON) =>
  markLesson(t.db, actor, { courseId: who.courseId, userId: who.userId, itemId, reason });
const undo = (who: InModules, itemId: string, markId: string) =>
  unmarkLesson(t.db, actor, { courseId: who.courseId, userId: who.userId, itemId, markId });

async function marked(who: InModules, itemId: string): Promise<string> {
  const result = await mark(who, itemId);
  if (result.status !== 'marked' || !result.mark) {
    throw new Error(result.status);
  }
  return result.mark.id;
}
async function finish(who: InModules, itemId: string) {
  const opened = await launchItem(t.db, { ...who, itemId });
  if (opened.status !== 'launched') {
    throw new Error(opened.status);
  }
  await confirmCompletion(t.db, { ...who, attemptId: opened.attempt.id });
}
const attemptsOf = ({ id }: InModules) => stored.attemptsOf(t.db, id);
const ownOf = async (who: InModules) => (await attemptsOf(who)).find(({ itemId }) => !itemId);
const statesOf = async (who: InModules) => {
  const answer = await findMyOutline(t.db, who);
  return 'outline' in answer
    ? answer.outline.modules.flatMap(({ items }) => items.map(({ state }) => state))
    : answer.status;
};
const countsOf = async (who: InModules) => {
  const answer = await findMyOutline(t.db, who);
  return 'outline' in answer ? answer.outline.course.itemCounts : answer.status;
};
const records = () =>
  t.db
    .select({
      action: auditEvents.action,
      by: auditEvents.actorId,
      who: auditEvents.targetId,
      details: auditEvents.details,
    })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, org))
    .orderBy(asc(auditEvents.createdAt));

describe('marking one lesson as completed', () => {
  it('counts it in the course without an attempt, a time or a score', async () => {
    const who = await two();
    const [intro, practice] = who.items;
    expect(await mark(who, intro)).toMatchObject({
      status: 'marked',
      changed: true,
      lessonCompleted: true,
      courseCompletedAt: null,
      mark: { reason: REASON, markedBy: actor.id },
    });
    expect((await attemptsOf(who)).map(({ itemId }) => itemId)).toEqual([null]);
    expect(await ownOf(who)).toMatchObject({ progress: 0.5, timeSpentSeconds: 0 });
    expect(await statesOf(who)).toEqual(['completed', 'not_started']);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    expect(await records()).toEqual([
      {
        action: 'enrolment.lesson_marked',
        by: actor.id,
        who: who.userId,
        details: { courseId: who.courseId, itemId: intro, lesson: 'Intro', reason: REASON },
      },
    ]);
    await finish(who, practice);
    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
  });

  it('completes the course with the last lesson, and gives its certificate', async () => {
    const who = await two();
    await t.db
      .insert(courseCertificateSettings)
      .values({ courseId: who.courseId, organisationId: org, enabled: true, validForMonths: null });
    await finish(who, who.items[0]);
    const result = await mark(who, who.items[1]);
    expect(result).toMatchObject({ status: 'marked', courseCompletedAt: expect.any(Date) });
    const given = await t.db
      .select()
      .from(courseCertificates)
      .where(eq(courseCertificates.enrolmentId, who.id));
    expect(given).toHaveLength(1);
  });

  it('counts a required lesson and never an optional one', async () => {
    const who = await seedInModules(t.db, org, [
      { title: 'More to read', optional: true },
      { title: 'Intro' },
      { title: 'Practice' },
    ]);
    const [extra, intro] = who.items;
    await marked(who, extra);
    expect(await ownOf(who)).toMatchObject({ progress: 0, completedAt: null });
    expect(await countsOf(who)).toEqual({ total: 2, completed: 0, optional: 1 });
    await marked(who, intro);
    expect(await ownOf(who)).toMatchObject({ progress: 0.5, completedAt: null });
    expect(await countsOf(who)).toEqual({ total: 2, completed: 1, optional: 1 });
    expect(await statesOf(who)).toEqual(['completed', 'completed', 'not_started']);
    expect(await finishedAt(t.db, who.id)).toBeNull();
  });

  it('completes the course once with the last required lesson, whatever is left of the others', async () => {
    const who = await seedInModules(t.db, org, [
      { title: 'Intro' },
      { title: 'Practice' },
      { title: 'More to read', optional: true },
    ]);
    const [intro, practice, extra] = who.items;
    await finish(who, intro);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    await marked(who, practice);
    const completedAt = await finishedAt(t.db, who.id);
    expect(completedAt).toBeInstanceOf(Date);
    expect(await ownOf(who)).toMatchObject({ progress: 1, completedAt });
    expect(await statesOf(who)).toEqual(['completed', 'completed', 'not_started']);
    await marked(who, extra);
    expect(await finishedAt(t.db, who.id)).toEqual(completedAt);
    expect(await ownOf(who)).toMatchObject({ progress: 1, completedAt });
  });

  it('opens the next lesson of a course in order', async () => {
    const who = await two();
    await t.db.update(courses).set({ inOrder: true }).where(eq(courses.id, who.courseId));
    const next = { ...who, itemId: who.items[1] };
    expect((await launchItem(t.db, next)).status).not.toBe('launched');
    await mark(who, who.items[0]);
    expect((await launchItem(t.db, next)).status).toBe('launched');
  });

  it('keeps how far they were, and what they do in it afterwards', async () => {
    const who = await two();
    const [intro] = who.items;
    await launchItem(t.db, { ...who, itemId: intro });
    const before = (await attemptsOf(who)).find(({ itemId }) => itemId === intro);
    await mark(who, intro);
    const after = (await attemptsOf(who)).find(({ itemId }) => itemId === intro);
    expect(after).toEqual(before);
    await finish(who, intro);
    const finished = (await attemptsOf(who)).find(({ itemId }) => itemId === intro);
    expect(finished?.completedAt).toBeInstanceOf(Date);
    expect(await ownOf(who)).toMatchObject({ progress: 0.5 });
  });

  it('is saved once when it is sent twice, and never over another mark', async () => {
    const who = await two();
    const id = await marked(who, who.items[0]);
    expect(await mark(who, who.items[0])).toMatchObject({ changed: false, mark: { id } });
    expect(await mark(who, who.items[0], 'Another reason')).toEqual({ status: 'mark_changed' });
    expect(await records()).toHaveLength(1);
  });

  it('is refused for what they completed themselves, and for what is not theirs', async () => {
    const who = await two();
    await finish(who, who.items[0]);
    expect(await mark(who, who.items[0])).toEqual({ status: 'completed' });
    const other = await two();
    expect(await mark(who, other.items[0])).toEqual({ status: 'lesson_not_found' });
    await hideItem(t.db, who.items[1]);
    expect(await mark(who, who.items[1])).toEqual({ status: 'lesson_not_found' });
    const elsewhere = { ...actor, organisationId: await seedOrganisation(t.db) };
    const lesson = { courseId: who.courseId, userId: who.userId, itemId: other.items[1] };
    expect(await markLesson(t.db, elsewhere, { ...lesson, reason: REASON })).toEqual({
      status: 'not_enrolled',
    });
    await removeByHand(t.db, actor, other);
    expect(await mark(other, other.items[0])).toEqual({ status: 'not_enrolled' });
  });
});

describe('undoing a lesson marked by hand', () => {
  it('leaves the lesson as if nobody had marked it', async () => {
    const who = await two();
    const id = await marked(who, who.items[0]);
    expect(await undo(who, who.items[0], id)).toMatchObject({
      status: 'taken_back',
      changed: true,
      lessonCompleted: false,
    });
    expect(await statesOf(who)).toEqual(['not_started', 'not_started']);
    expect(await attemptsOf(who)).toEqual([]);
    expect((await records()).map(({ action }) => action)).toEqual([
      'enrolment.lesson_marked',
      'enrolment.lesson_mark_removed',
    ]);
    // Sent once more, as after an answer that was lost.
    expect(await undo(who, who.items[0], id)).toMatchObject({ changed: false });
    expect(await records()).toHaveLength(2);
  });

  it('keeps what they finished themselves since', async () => {
    const who = await two();
    const id = await marked(who, who.items[0]);
    await finish(who, who.items[0]);
    expect(await undo(who, who.items[0], id)).toMatchObject({ lessonCompleted: true });
    expect(await statesOf(who)).toEqual(['completed', 'not_started']);
    expect(await ownOf(who)).toMatchObject({ progress: 0.5 });
  });

  it('keeps a completed course completed', async () => {
    const who = await two();
    await finish(who, who.items[0]);
    const id = await marked(who, who.items[1]);
    const completedAt = await finishedAt(t.db, who.id);
    expect(completedAt).toBeInstanceOf(Date);
    expect(await undo(who, who.items[1], id)).toMatchObject({ courseCompletedAt: completedAt });
    expect(await finishedAt(t.db, who.id)).toEqual(completedAt);
  });

  it('never takes back a newer mark than the one that was seen', async () => {
    const who = await two();
    const first = await marked(who, who.items[0]);
    await undo(who, who.items[0], first);
    const second = await marked(who, who.items[0]);
    expect(await undo(who, who.items[0], first)).toEqual({ status: 'mark_changed' });
    const left = await t.db.select().from(lessonMarks).where(eq(lessonMarks.enrolmentId, who.id));
    expect(left.map(({ id }) => id)).toEqual([second]);
  });
});

describe('someone who never opened the course', () => {
  const scopeOf = () => wholeOrganisation(org);
  const readBy = async (who: InModules) => {
    const list = await listCourseLearners(t.db, {
      ...{ scope: scopeOf(), courseId: who.courseId, limit: 5 },
    });
    const own = await listPersonCourses(t.db, { scope: scopeOf(), userId: who.userId, limit: 5 });
    return [list, own].map((page) => page && 'items' in page && page.items[0].attempt);
  };
  const recentOf = async (who: InModules) => {
    const window = { asOf: new Date(), months: 1, recent: 5, dueSoonDays: 1 };
    return (await readMySummary(t.db, { ...who, organisationId: org, ...window })).recent;
  };

  it('is further by a mark, with neither a start nor a visit', async () => {
    const who = await two();
    await marked(who, who.items[0]);
    for (const attempt of await readBy(who)) {
      expect(attempt).toMatchObject({ progress: 0.5, unopened: true });
    }
    expect(await recentOf(who)).toEqual([]);
  });

  it('stays without them when marks complete the course, also after an undo', async () => {
    const who = await two();
    await marked(who, who.items[0]);
    const id = await marked(who, who.items[1]);
    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
    expect(await readBy(who)).toMatchObject([{ unopened: true }, { unopened: true }]);
    await undo(who, who.items[1], id);
    expect(await readBy(who)).toMatchObject([{ unopened: true }, { unopened: true }]);
    expect(await recentOf(who)).toEqual([]);
  });

  it('starts when they open a lesson, and not when the mark was made', async () => {
    const who = await two();
    await marked(who, who.items[0]);
    const early = new Date('2026-01-01T00:00:00.000Z');
    await t.db.update(attempts).set({ startedAt: early }).where(eq(attempts.enrolmentId, who.id));
    await launchItem(t.db, { ...who, itemId: who.items[1] });
    const started = (await ownOf(who))?.startedAt;
    expect(started?.getTime()).toBeGreaterThan(early.getTime());
    for (const attempt of await readBy(who)) {
      expect(attempt).not.toHaveProperty('unopened');
    }
    expect(await recentOf(who)).toHaveLength(1);
    await launchItem(t.db, { ...who, itemId: who.items[1] });
    expect((await ownOf(who))?.startedAt).toEqual(started);
  });
});

describe('what the staff read of a mark', () => {
  it('has the reason in the history, and counts the person once in the report', async () => {
    const who = await two();
    await launchItem(t.db, { ...who, itemId: who.items[0] });
    await mark(who, who.items[0]);
    await mark(who, who.items[1]);
    const scope = wholeOrganisation(org);
    const history = await lessonHistory(t.db, { ...who, scope });
    expect(history).toMatchObject([
      { title: 'Intro', attempt: { completedAt: null }, mark: { reason: REASON } },
      { title: 'Practice', attempt: null, mark: { reason: REASON } },
    ]);
    const report = await lessonReport(t.db, { scope, courseId: who.courseId });
    expect(report).toMatchObject([
      { started: 1, finished: 1 },
      { started: 1, finished: 1 },
    ]);
  });
});
