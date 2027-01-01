import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  hideItem,
  setHidden,
  setModuleHidden,
  setOpening,
} from '../../__tests__/course-item-seeds.js';
import {
  digest,
  seedLtiLearner,
  seedLtiTool,
  startedLaunch,
  TOOL_VALUES,
} from '../../__tests__/lti-seeds.js';
import {
  seedToolLessons,
  startedLesson,
  type ToolLessons,
} from '../../__tests__/lti-lesson-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { courseItems, courses, enrolments, ltiLaunches, ltiTools } from '../../schema.js';
import { spendLtiAuth } from '../launch-auth.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const spend = ({ launchId, bind }: { launchId: string; bind: string }) =>
  spendLtiAuth(t.db, launchId, digest(bind), TOOL_VALUES.redirectUris[0]);

const changeLesson = (id: string, values: Partial<typeof courseItems.$inferInsert>) =>
  t.db.update(courseItems).set(values).where(eq(courseItems.id, id));

const close = (db: OpenTestDb['db'], id: string) => setOpening(db, id, { opensAfterDays: 1 });

describe('a launch of a lesson', () => {
  it('goes to the address of the lesson, and names it inside its course', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first] = learner.items;
    await changeLesson(first, { title: 'Call a customer', contentUrl: 'https://tool.test/call' });
    const [course] = await t.db.select().from(courses).where(eq(courses.id, learner.courseId));

    const started = await startedLesson(t.db, learner, first);

    expect(await spend(started)).toMatchObject({
      courseId: learner.courseId,
      courseTitle: course.title,
      itemId: first,
      resourceTitle: 'Call a customer',
      targetLinkUri: 'https://tool.test/call',
      attemptId: started.attemptId,
      lineItemId: started.lineItemId,
      subject: started.subject,
    });
    const [kept] = await t.db
      .select()
      .from(ltiLaunches)
      .where(eq(ltiLaunches.id, started.launchId));
    expect(kept).toMatchObject({ courseId: learner.courseId, itemId: first });
  });

  it('has a score column of its own, also with the same tool in another lesson', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first, second] = learner.items;
    const one = await startedLesson(t.db, learner, first);
    const other = await startedLesson(t.db, learner, second);
    const again = await startedLesson(t.db, learner, first);
    expect(other.lineItemId).not.toBe(one.lineItemId);
    expect(again.lineItemId).toBe(one.lineItemId);
    expect(other.subject).toBe(one.subject);
    expect((await spend(one))?.lineItemId).toBe(one.lineItemId);
    expect((await spend(other))?.lineItemId).toBe(other.lineItemId);
  });

  it('keeps the address it started with, when the lesson gets another in between', async () => {
    const learner = await seedToolLessons(t.db, org);
    const [first] = learner.items;
    const started = await startedLesson(t.db, learner, first);
    await changeLesson(first, { contentUrl: 'https://tool.test/later' });
    expect((await spend(started))?.targetLinkUri).toContain('activity=2');
  });
});

describe('a launch of a lesson that is open', () => {
  it.each([
    ['the lesson was taken out', (l: ToolLessons) => hideItem(t.db, l.items[0])],
    ['the lesson was hidden', (l: ToolLessons) => setHidden(t.db, l.items[0])],
    ['its module was hidden', (l: ToolLessons) => setModuleHidden(t.db, l.module.id)],
    ['the lesson was given a day to come', (l: ToolLessons) => close(t.db, l.items[0])],
    [
      'the lesson opens another tool now',
      async (l: ToolLessons) => {
        const { id: ltiToolId } = await seedLtiTool(t.db, org);
        await changeLesson(l.items[0], { ltiToolId });
      },
    ],
    [
      'the tool gave up the address the token would go to',
      (l: ToolLessons) =>
        t.db
          .update(ltiTools)
          .set({ redirectUris: ['https://tool.example.test/new'] })
          .where(eq(ltiTools.id, l.toolId)),
    ],
    [
      'the course is no longer published',
      (l: ToolLessons) =>
        t.db.update(courses).set({ published: false }).where(eq(courses.id, l.courseId)),
    ],
    [
      'the person was taken off the course',
      (l: ToolLessons) =>
        t.db.update(enrolments).set({ removedAt: new Date() }).where(eq(enrolments.id, l.id)),
    ],
  ] as const)('signs nobody in once %s', async (_, change) => {
    const learner = await seedToolLessons(t.db, org);
    const started = await startedLesson(t.db, learner, learner.items[0]);
    await change(learner);
    expect(await spend(started)).toBeUndefined();
  });

  it.each([
    ['taken out', hideItem],
    ['hidden', setHidden],
    ['given a day to come', close],
  ])('finds no address to start at once its lesson was %s', async (_, change) => {
    const learner = await seedToolLessons(t.db, org);
    const [first] = learner.items;
    const started = await startedLesson(t.db, learner, first, () => change(t.db, first));
    expect(started.targetLinkUri).toBeNull();
  });
});

it('a launch of a whole course names no lesson', async () => {
  const learner = await seedLtiLearner(t.db, org);
  const spent = await spend(await startedLaunch(t.db, learner));
  expect(spent).toMatchObject({ courseId: learner.courseId, itemId: null });
  expect(spent?.resourceTitle).toBe(spent?.courseTitle);
});
