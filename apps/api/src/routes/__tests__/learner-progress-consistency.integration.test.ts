import { and, eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { FoundLessons, MyCourseList, MyLearningSummary } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { pathCalls, toPerson } from '../../__tests__/learning-paths.js';
import { finish, open, sure } from '../../__tests__/same-counts/doings.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PAST = new Date('2000-01-01T00:00:00.000Z');
const DESCRIPTION = 'Café safety lesson';

async function coursesOf(w: World, learner: Actor) {
  const admin = await w.actor(['admin']);
  const to = pathCalls(w, admin);
  const course = (title: string) => seedCourse(w.db, w.org, { title, description: DESCRIPTION });
  const late = await course('Late');
  const working = await course('Working');
  const finished = await course('Finished');
  const ended = await course('Unfinished when access ended');
  const inPaths = await course('In two paths');

  for (const courseId of [late, working, finished, ended]) {
    await sure(admin, 'put', `/courses/${courseId}/enrolments/${learner.id}`);
  }
  for (const title of ['First path', 'Second path']) {
    await to.give(await to.path([inPaths], title), toPerson(learner.id), {
      kind: 'relative',
      days: 3,
    });
  }
  await open(learner, working);
  await open(learner, ended);
  await finish(learner, finished);

  const mine = eq(schema.enrolments.userId, learner.id);
  const inCourse = (id: string) => and(mine, eq(schema.enrolments.courseId, id));
  // Tie the sort times, so the cursor must break ties without relying on any generated ID's order.
  await w.db.update(schema.enrolments).set({ createdAt: PAST }).where(mine);
  await w.db.update(schema.enrolments).set({ dueAt: PAST }).where(inCourse(late));
  for (const id of [finished, ended]) {
    await w.db.update(schema.enrolments).set({ endsAt: PAST }).where(inCourse(id));
  }
  return { late, working, finished, ended, inPaths };
}

async function otherOrganisationCourse(w: World) {
  const learner = await w.actor([], w.otherOrg);
  const courseId = await seedCourse(w.db, w.otherOrg, { description: DESCRIPTION });
  await w.db.insert(schema.enrolments).values({
    organisationId: w.otherOrg,
    userId: learner.id,
    courseId,
  });
}

async function readPages<Row>(
  expectedSizes: readonly number[],
  read: (cursor: string | null) => Promise<{ items: Row[]; nextCursor: string | null }>,
): Promise<Row[]> {
  const items: Row[] = [];
  let cursor: string | null = null;
  for (const [index, size] of expectedSizes.entries()) {
    const page = await read(cursor);
    expect(page.items).toHaveLength(size);
    items.push(...page.items);
    cursor = page.nextCursor;
    if (index < expectedSizes.length - 1) {
      expect(cursor).not.toBeNull();
    }
  }
  expect(cursor).toBeNull();
  return items;
}

const after = (cursor: string | null) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');

it('agrees on course progress across cursor pages and searches only lessons still open', async () => {
  const w = await openWorld();
  try {
    const learner = await w.actor();
    const { late, working, finished, ended, inPaths } = await coursesOf(w, learner);
    await otherOrganisationCourse(w);

    const counts = { total: 5, notStarted: 2, inProgress: 1, completed: 1, ended: 1 };
    expect(await sure(learner, 'get', '/me/progress')).toEqual(counts);
    const summary = MyLearningSummary.parse(await sure(learner, 'get', '/me/progress/summary'));
    expect(summary.courses).toEqual(counts);
    expect(summary.recent.map(({ courseId }) => courseId).sort()).toEqual(
      [working, finished].sort(),
    );

    const courses = await readPages([2, 2, 1], async (cursor) =>
      MyCourseList.parse(
        await sure(learner, 'get', `/me/courses?limit=2&pathDates=true${after(cursor)}`),
      ),
    );
    expect(courses[0]?.course.id).toBe(late);
    expect(courses.map(({ course, countedAs }) => [course.id, countedAs]).sort()).toEqual(
      [
        [late, 'not_started'],
        [working, 'in_progress'],
        [finished, 'completed'],
        [ended, 'ended'],
        [inPaths, 'not_started'],
      ].sort(),
    );
    expect(courses.find(({ course }) => course.id === inPaths)).toMatchObject({
      pathDueAt: expect.any(String),
    });

    const found = await readPages([1, 1, 1], async (cursor) =>
      FoundLessons.parse(
        await sure(learner, 'get', `/me/lesson-search?limit=1&q=cafe${after(cursor)}`),
      ),
    );
    expect(found.map(({ courseId }) => courseId).sort()).toEqual([late, working, inPaths].sort());
  } finally {
    await w.close();
  }
}, 60_000);
