import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { ENDED, OPEN, setEnd } from '../../__tests__/access-end.js';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { LINK_ITEM } from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { attempts, enrolments } from '../../schema.js';
import { listMyCourses, summariseMyCourses } from '../lists.js';
import { findMyCourse } from '../my-course.js';
import { readMySummary } from '../my-summary.js';

let t: OpenTestDb;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const ENDS = { never: null, later: OPEN, passed: ENDED } as const;
type End = keyof typeof ENDS;
type Progress = 'untouched' | 'begun' | 'completed' | 'lessons added since';

const TABLE: [Progress, End, countedAs: string][] = [
  ['untouched', 'never', 'not_started'],
  ['untouched', 'later', 'not_started'],
  ['untouched', 'passed', 'ended'],
  ['begun', 'never', 'in_progress'],
  ['begun', 'later', 'in_progress'],
  ['begun', 'passed', 'ended'],
  ['completed', 'never', 'completed'],
  ['completed', 'later', 'completed'],
  ['completed', 'passed', 'completed'],
  ['lessons added since', 'never', 'completed'],
  ['lessons added since', 'later', 'completed'],
  ['lessons added since', 'passed', 'completed'],
];

/** One course of two lessons for this person, as far as the table says. */
async function give(userId: string, progress: Progress, end: End): Promise<string> {
  const { courseId, items, ...seeded } = await seedInModules(t.db, organisationId, [
    LINK_ITEM,
    LINK_ITEM,
  ]);
  const mine = and(eq(enrolments.userId, seeded.userId), eq(enrolments.courseId, courseId));
  const isDone = progress === 'completed' || progress === 'lessons added since';
  const [held] = await t.db
    .update(enrolments)
    .set({ userId, completedAt: isDone ? new Date() : null })
    .where(mine)
    .returning();
  const enrolmentId = held!.id;
  if (progress !== 'untouched') {
    await t.db.insert(attempts).values({ organisationId, enrolmentId, progress: 0.5 });
  }
  if (progress === 'completed') {
    await Promise.all(items.map((itemId) => hideItem(t.db, itemId)));
  }
  await setEnd(t.db, { organisationId, userId, courseId }, ENDS[end]);
  return courseId;
}

it.each(TABLE)('%s, access ends %s: counted as %s', async (progress, end, countedAs) => {
  const userId = await seedPerson(t.db, organisationId);
  const courseId = await give(userId, progress, end);
  const { items } = await listMyCourses(t.db, { organisationId, userId, limit: 5 });
  expect(items.map((item) => item.countedAs)).toEqual([countedAs]);
  expect(await findMyCourse(t.db, { organisationId, userId, courseId })).toMatchObject({
    course: { countedAs },
  });
});

it('goes by the attempt at the course, as its state does, not by one at a lesson alone', async () => {
  const { courseId, items, userId } = await seedInModules(t.db, organisationId, [LINK_ITEM]);
  const learner = { organisationId, userId };
  const [held] = await t.db.select().from(enrolments).where(eq(enrolments.courseId, courseId));
  await t.db
    .insert(attempts)
    .values({ organisationId, enrolmentId: held!.id, itemId: items[0], number: 2, progress: 0.5 });
  const { items: mine } = await listMyCourses(t.db, { ...learner, limit: 5 });
  expect(mine).toMatchObject([{ state: 'not_started', countedAs: 'not_started' }]);
});

it('every figure is the number of courses the list counts so, over its pages', async () => {
  const userId = await seedPerson(t.db, organisationId);
  for (const [progress, end] of TABLE) {
    await give(userId, progress, end);
  }
  const learner = { organisationId, userId };
  const first = await listMyCourses(t.db, { ...learner, limit: 5 });
  const second = await listMyCourses(t.db, { ...learner, limit: 50, after: first.next! });
  const listed = [...first.items, ...second.items];
  const countOf = (as: string) => listed.filter(({ countedAs }) => countedAs === as).length;
  const figures = {
    total: listed.length,
    notStarted: countOf('not_started'),
    inProgress: countOf('in_progress'),
    completed: countOf('completed'),
    ended: countOf('ended'),
  };
  expect(figures).toEqual({ total: 12, notStarted: 2, inProgress: 2, completed: 6, ended: 2 });
  expect(await summariseMyCourses(t.db, learner)).toEqual(figures);
  const summary = await readMySummary(t.db, {
    ...learner,
    asOf: new Date(),
    months: 6,
    recent: 4,
    dueSoonDays: 14,
  });
  expect(summary.courses).toEqual(figures);
  // Only a course that still opens has something to do again.
  expect(summary.reopened).toBe(2);
});
