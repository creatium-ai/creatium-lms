import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { finishedAt, hideItem } from '../../__tests__/course-item-seeds.js';
import { ageAttempt, deactivate, stored } from '../../__tests__/course-seeds.js';
import {
  scoreFor,
  seedToolLessons,
  startedLesson,
  type ToolLessons,
} from '../../__tests__/lti-lesson-seeds.js';
import { seedLtiLearner, seedLtiTool, startedLaunch } from '../../__tests__/lti-seeds.js';
import { VIDEO_ITEM } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { launchItem } from '../../courses/items/launch.js';
import { reportProgress } from '../../courses/progress.js';
import { listKeptResults } from '../../courses/scores.js';
import { attempts, courseItems, courses, enrolments, ltiResults } from '../../schema.js';
import { findLtiLineItem, listLtiLineItems } from '../line-items.js';
import { recordLtiScore } from '../scores.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const scopeOf = ({ toolId, organisationId }: { toolId: string; organisationId: string }) => ({
  toolId,
  organisationId,
});

const attemptAt = async (learner: ToolLessons, itemId: string) =>
  (
    await t.db
      .select()
      .from(attempts)
      .where(and(eq(attempts.enrolmentId, learner.id), eq(attempts.itemId, itemId)))
  )[0];

const courseAttempt = async (learner: ToolLessons) =>
  (await stored.attemptsOf(t.db, learner.id)).find(({ itemId }) => itemId === null);

const scoresOf = async (learner: ToolLessons) =>
  (await listKeptResults(t.db, org, [learner.id])).map(({ item, lti }) => [
    item?.id,
    lti?.scoreGiven,
  ]);

describe('a score of a lesson', () => {
  it('lands on that lesson only, though the other one opens the same tool', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first, second] = learner.items;
    const one = await startedLesson(t.db, learner, first);
    const other = await startedLesson(t.db, learner, second);
    expect(await recordLtiScore(t.db, scopeOf(learner), scoreFor(other))).toBe('recorded');
    expect(await attemptAt(learner, second)).toMatchObject({ progress: 1 });
    expect((await attemptAt(learner, second)).completedAt).toBeInstanceOf(Date);
    expect(await attemptAt(learner, first)).toMatchObject({ progress: 0, completedAt: null });
    expect(await courseAttempt(learner)).toMatchObject({ progress: 0.5, completedAt: null });
    expect(await finishedAt(t.db, learner.id)).toBeNull();

    await recordLtiScore(t.db, scopeOf(learner), scoreFor(one, { scoreGiven: 4 }));
    expect(await finishedAt(t.db, learner.id)).toBeInstanceOf(Date);
    expect(await scoresOf(learner)).toEqual([
      [first, 4],
      [second, 7],
    ]);
  });

  it('finishes a course with a video only once the video is watched too', async () => {
    const learner = await seedToolLessons(t.db, org, [{ ...VIDEO_ITEM, durationSeconds: 60 }]);
    const [first, second, video] = learner.items;
    await hideItem(t.db, second);
    const started = await startedLesson(t.db, learner, first);
    await recordLtiScore(t.db, scopeOf(learner), scoreFor(started));
    expect(await finishedAt(t.db, learner.id)).toBeNull();

    const watching = await launchItem(t.db, { ...learner, itemId: video });
    if (watching.status !== 'launched') {
      throw new Error('the video did not launch');
    }
    const { attempt, launchId } = watching;
    await ageAttempt(t.db, attempt.id, 90);
    const watched = { launchId, watchedSeconds: 60, positionSeconds: 60 };
    await reportProgress(t.db, { ...learner, attemptId: attempt.id, ...watched });
    expect(await finishedAt(t.db, learner.id)).toBeInstanceOf(Date);
  });

  it('is of the person it names', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first] = learner.items;
    const started = await startedLesson(t.db, learner, first);
    const elsewhere = await seedToolLessons(t.db, org);
    const other = await startedLesson(t.db, elsewhere, elsewhere.items[0]);
    const record = scoreFor({ lineItemId: started.lineItemId, subject: other.subject });
    expect(await recordLtiScore(t.db, scopeOf(learner), record)).toBe('unknown_person');
    expect(await attemptAt(learner, first)).toMatchObject({ progress: 0 });
  });

  it('moves nothing until the tool says the work is done, and is kept', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first] = learner.items;
    const started = await startedLesson(t.db, learner, first);
    const early = { completed: false, activityProgress: 'InProgress' };
    expect(await recordLtiScore(t.db, scopeOf(learner), scoreFor(started, early))).toBe('recorded');
    expect(await attemptAt(learner, first)).toMatchObject({ progress: 0, completedAt: null });
    expect(await scoresOf(learner)).toEqual([[first, 7]]);
  });

  it('never undoes what was done, and an older one is ignored', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first] = learner.items;
    const started = await startedLesson(t.db, learner, first);
    const timestamp = new Date().toISOString();
    await recordLtiScore(t.db, scopeOf(learner), scoreFor(started, { timestamp }));
    const done = await attemptAt(learner, first);
    const later = { completed: false, scoreGiven: 2 };
    expect(await recordLtiScore(t.db, scopeOf(learner), scoreFor(started, later))).toBe('recorded');
    expect((await attemptAt(learner, first)).completedAt).toEqual(done.completedAt);
    expect(await recordLtiScore(t.db, scopeOf(learner), scoreFor(started, { timestamp }))).toBe(
      'stale',
    );
    expect(await scoresOf(learner)).toEqual([[first, 2]]);
  });

  it('says which lesson and which course it completed, once', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first, second] = learner.items;
    await hideItem(t.db, second);
    const started = await startedLesson(t.db, learner, first);
    const onLearned = vi.fn();
    await recordLtiScore(t.db, scopeOf(learner), scoreFor(started), onLearned);
    await recordLtiScore(t.db, scopeOf(learner), scoreFor(started), onLearned);
    const about = { organisationId: org, userId: learner.userId, courseId: learner.courseId };
    const course = await courseAttempt(learner);
    expect(onLearned.mock.calls).toEqual([
      [
        [
          { type: 'lesson_completed', ...about, itemId: first, attemptId: started.attemptId },
          { type: 'course_completed', ...about, attemptId: course?.id },
        ],
      ],
    ]);
  });
});

describe('a score that comes too late', () => {
  it.each([
    ['the lesson was taken out', 'no_line_item', (l: ToolLessons) => hideItem(t.db, l.items[0])],
    [
      'the lesson opens another tool',
      'no_line_item',
      async (l: ToolLessons) => {
        const { id: ltiToolId } = await seedLtiTool(t.db, org);
        await t.db.update(courseItems).set({ ltiToolId }).where(eq(courseItems.id, l.items[0]));
      },
    ],
    [
      'the person was taken off the course',
      'not_enrolled',
      (l: ToolLessons) =>
        t.db.update(enrolments).set({ removedAt: new Date() }).where(eq(enrolments.id, l.id)),
    ],
    ['the account was closed', 'not_enrolled', (l: ToolLessons) => deactivate(t.db, l.userId)],
  ] as const)('is refused once %s', async (_, refused, change) => {
    const learner = await seedToolLessons(t.db, org);
    const started = await startedLesson(t.db, learner, learner.items[0]);
    await change(learner);
    expect(await recordLtiScore(t.db, scopeOf(learner), scoreFor(started))).toBe(refused);
    expect(await attemptAt(learner, learner.items[0])).toMatchObject({ progress: 0 });
    const kept = await t.db.select().from(ltiResults).where(eq(ltiResults.userId, learner.userId));
    expect(kept).toEqual([]);
  });
});

describe('the score columns of a tool', () => {
  it('are one for each lesson, inside the course', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first, second] = learner.items;
    const { lineItemId: one } = await startedLesson(t.db, learner, first);
    const { lineItemId: other } = await startedLesson(t.db, learner, second);
    const { courseId } = learner;
    const scope = scopeOf(learner);
    const all = await listLtiLineItems(t.db, scope, { contextId: courseId, limit: 10 });
    expect(all).toMatchObject([
      { id: one, courseId, resourceLinkId: first, label: 'Practice in the tool' },
      { id: other, courseId, resourceLinkId: second },
    ]);
    const only = { contextId: courseId, resourceLinkId: second, limit: 10 };
    expect(await listLtiLineItems(t.db, scope, only)).toMatchObject([{ id: other }]);
    expect(await findLtiLineItem(t.db, scope, one)).toMatchObject({ resourceLinkId: first });
  });

  it('leave out a lesson that was taken out, and what another tool or company has', async () => {
    const learner = await seedToolLessons(t.db, org);
    const { lineItemId } = await startedLesson(t.db, learner, learner.items[0]);
    const other = await seedToolLessons(t.db, org);
    expect(await findLtiLineItem(t.db, scopeOf(other), lineItemId)).toBeUndefined();
    const elsewhere = { ...scopeOf(learner), organisationId: await seedOrganisation(t.db) };
    expect(await findLtiLineItem(t.db, elsewhere, lineItemId)).toBeUndefined();
    await hideItem(t.db, learner.items[0]);
    expect(await findLtiLineItem(t.db, scopeOf(learner), lineItemId)).toBeUndefined();
  });

  // People can be enrolled in a deleted course only by an API older than this one.
  it.each([
    [
      'a lesson',
      async () => {
        const learner = await seedToolLessons(t.db, org);
        return { learner, ...(await startedLesson(t.db, learner, learner.items[0])) };
      },
    ],
    [
      'the whole course',
      async () => {
        const learner = await seedLtiLearner(t.db, org);
        return { learner, ...(await startedLaunch(t.db, learner)) };
      },
    ],
  ])('leave out %s once the course is deleted', async (_, open) => {
    const { learner, lineItemId } = await open();
    const { courseId } = learner;
    const listed = () => listLtiLineItems(t.db, scopeOf(learner), { limit: 10 });
    expect(await listed()).toHaveLength(1);
    await t.db
      .update(courses)
      .set({ published: false, deletedAt: new Date() })
      .where(eq(courses.id, courseId));
    expect(await listed()).toEqual([]);
    expect(await findLtiLineItem(t.db, scopeOf(learner), lineItemId)).toBeUndefined();
  });

  it('are the course itself for a course that is a tool as a whole', async () => {
    const learner = await seedLtiLearner(t.db, org);
    const { lineItemId } = await startedLaunch(t.db, learner);
    expect(await findLtiLineItem(t.db, scopeOf(learner), lineItemId)).toMatchObject({
      courseId: learner.courseId,
      resourceLinkId: learner.courseId,
    });
  });
});
