import { ok } from 'node:assert/strict';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { CourseProgress, Gradebook, MyCourse, MyOutline, MyProgress } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { type Actor } from '../../__tests__/world.js';
import { launchedLearner, openToolWorld, type ToolWorld } from './launched-learner.js';

let w: ToolWorld;
let manager: Actor;

beforeAll(async () => {
  w = await openToolWorld();
  manager = await w.actor(['manager']);
});
afterAll(() => w.close());

async function gradebook() {
  const { learner, courseId, clientId, lineItem, subject, attemptId } = await launchedLearner(w);
  const granted = await w.tool.askToken(await w.tool.assertion(clientId));
  expect(granted.status).toBe(200);
  const token = (granted.body as { access_token: string }).access_token;
  const start = Date.now() - 60_000;
  const send = (second: number, changes: object) =>
    w.tool.postScore(token, lineItem, {
      userId: subject,
      timestamp: new Date(start + second * 1000).toISOString(),
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      ...changes,
    });
  const report = async () => {
    const res = await manager.call('get', `/progress/courses/${courseId}/learners`);
    return CourseProgress.parse(res.body).items[0].scores;
  };
  const course = async () => {
    const res = await learner.call('get', `/me/courses/${courseId}`);
    return MyCourse.parse(res.body);
  };
  return { send, report, course, learner, courseId, attemptId };
}

async function expectCompleted(book: Awaited<ReturnType<typeof gradebook>>, completedAt: string) {
  const { learner, courseId, attemptId } = book;
  const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
  const progress = await learner.call('get', `/me/progress?courseId=${courseId}`);
  expect([outline.status, progress.status]).toEqual([200, 200]);
  const completed = { courseId, state: 'completed', completedAt, attempt: { attemptId } };
  expect(MyOutline.parse(outline.body)).toMatchObject(completed);
  expect(MyProgress.parse(progress.body)).toMatchObject(completed);
}

async function savedGrade(attemptId: string) {
  const { ltiResults } = schema;
  const rows = await w.db.select().from(ltiResults).where(eq(ltiResults.attemptId, attemptId));
  expect(rows).toHaveLength(1);
  return rows[0];
}

const points = { scoreGiven: 7, scoreMaximum: 10 };

it('shows a learner corrected tool grades only while the course shares grades', async () => {
  const book = await gradebook();
  const { courseId, learner, send } = book;
  const admin = await w.actor(['admin']);
  const off = { enabled: false };
  const on = { enabled: true, weights: [{ itemId: courseId, weight: 1 }] };
  const settings = `/courses/${courseId}/grade-settings`;
  const mine = async () => {
    const res = await learner.call('get', `/me/courses/${courseId}/grades`);
    expect(res.status).toBe(200);
    return res.body;
  };
  const check = async (grade: object, scores: object[]) => {
    const staff = await manager.call('get', `/progress/courses/${courseId}/gradebook`);
    const { items } = Gradebook.parse(staff.body);
    expect(items).toMatchObject([{ userId: learner.id, grade, scores }]);
    expect(await mine()).toMatchObject({ enabled: true, grade, scores });
  };
  expect((await send(1, { scoreGiven: 17, scoreMaximum: 20 })).status).toBe(204);
  const { completedAt } = await book.course();
  ok(completedAt);
  expect(await mine()).toEqual(off);
  expect((await admin.call('put', settings, { was: off, settings: on })).status).toBe(200);
  await check({ status: 'graded', score: 0.85 }, [{ lessonId: courseId, raw: 17, scaled: 0.85 }]);

  expect((await send(2, { gradingProgress: 'PendingManual' })).status).toBe(204);
  await check({ status: 'pending', missing: [courseId], soFar: null }, []);
  await expectCompleted(book, completedAt);

  expect((await send(3, { scoreGiven: 0, scoreMaximum: 20 })).status).toBe(204);
  await check({ status: 'graded', score: 0 }, [{ lessonId: courseId, raw: 0, scaled: 0 }]);
  expect((await admin.call('put', settings, { was: on, settings: off })).status).toBe(200);
  expect(await mine()).toEqual(off);
  await expectCompleted(book, completedAt);
});

it('shows a correction to zero as a final grade', async () => {
  const { send, report } = await gradebook();
  expect((await send(1, points)).status).toBe(204);
  expect((await send(2, { ...points, scoreGiven: 0 })).status).toBe(204);
  expect(await report()).toMatchObject([{ raw: 0, scaled: 0, final: true }]);
});

it('keeps a withdrawn grade hidden until a newer correction without moving completion', async () => {
  const book = await gradebook();
  const { send, report, course, attemptId } = book;
  expect((await send(1, points)).status).toBe(204);
  expect(await report()).toMatchObject([{ raw: 7, final: true }]);
  const { completedAt } = await course();
  ok(completedAt);
  await expectCompleted(book, completedAt);
  expect(await savedGrade(attemptId)).toMatchObject({
    scoreGiven: 7,
    gradingProgress: 'FullyGraded',
  });
  expect((await send(3, { gradingProgress: 'PendingManual' })).status).toBe(204);
  expect(await report()).toEqual([]);
  expect((await course()).completedAt).toBe(completedAt);
  await expectCompleted(book, completedAt);
  expect(await savedGrade(attemptId)).toMatchObject({ gradingProgress: 'PendingManual' });

  for (const second of [2, 3]) {
    expect((await send(second, points)).status).toBe(204);
    expect(await report()).toEqual([]);
  }

  expect((await send(4, { ...points, scoreGiven: 9 })).status).toBe(204);
  expect(await report()).toMatchObject([{ raw: 9, scaled: 0.9, final: true }]);
  expect((await course()).completedAt).toBe(completedAt);
  await expectCompleted(book, completedAt);
  expect(await savedGrade(attemptId)).toMatchObject({
    scoreGiven: 9,
    gradingProgress: 'FullyGraded',
  });
});

it('shows a final grade for a submission while the learner can still resubmit', async () => {
  const { send, report, course } = await gradebook();
  expect((await send(1, { ...points, activityProgress: 'Submitted' })).status).toBe(204);
  expect(await report()).toMatchObject([{ raw: 7, scaled: 0.7, final: true }]);
  expect((await course()).state).toBe('in_progress');
});

it('tells the tool which field is missing and accepts the corrected grade at the same time', async () => {
  const { send, report, course } = await gradebook();
  const refused = await send(1, { scoreGiven: 7 });
  expect(refused.status).toBe(400);
  expect(refused.body).toMatchObject({ error: expect.stringContaining('scoreMaximum') });
  expect((await course()).completedAt).toBeNull();
  expect((await send(1, points)).status).toBe(204);
  expect(await report()).toMatchObject([{ raw: 7, scaled: 0.7, final: true }]);
});
