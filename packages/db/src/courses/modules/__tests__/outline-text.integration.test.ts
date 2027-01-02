import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { removalOf } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import {
  copyCourse,
  findCourseModules,
  findMyOutline,
  launchItem,
  restoreItem,
  saveCourseModules,
} from '../../index.js';

const { courseItems, courseModules } = schema;

let t: OpenTestDb;
let who: InModules;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  const opened = { completionRule: 'on_open' } as const;
  who = await seedInModules(t.db, await seedOrganisation(t.db), [opened, opened]);
});

const ABOVE = 'Watch this first.\nIt takes 5 minutes.';
const BELOW = 'Now talk to your manager.';

/** Saves the course as its author sends it: with these texts, or without any. */
const save = (
  revision: number,
  textAbove?: string | null,
  textBelow?: string | null,
  lessons = who.items,
) =>
  saveCourseModules(t.db, unnamed(who.organisationId), {
    courseId: who.courseId,
    revision,
    modules: [
      {
        ...{ id: who.module.id, title: 'First', textBelow },
        items: lessons.map((id, at) => ({
          ...{ id, title: `Part ${at}`, description: null },
          ...(at === lessons.length - 1 && { textAbove }),
        })),
      },
    ],
  });

async function seen() {
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  const { itemCounts, modules, course } = result.outline;
  const texts = modules.map(({ textBelow, items }) => [
    ...items.map(({ textAbove }) => textAbove),
    textBelow,
  ]);
  return { itemCounts, texts, completedAt: course.completedAt };
}

async function stored(courseId = who.courseId) {
  const found = await findCourseModules(t.db, who.organisationId, courseId);
  return found?.modules.map(({ textBelow, items }) => [
    ...items.map(({ textAbove }) => textAbove),
    textBelow,
  ]);
}

it('shows learners the texts, and counts only the lessons', async () => {
  await save(0);
  expect(await seen()).toMatchObject({
    itemCounts: { total: 2, completed: 0 },
    texts: [[undefined, undefined, undefined]],
  });
  expect(await save(1, ABOVE, BELOW)).toMatchObject({
    status: 'saved',
    counts: { modulesChanged: 1, itemsChanged: 1, itemsAdded: 0 },
  });
  expect(await seen()).toMatchObject({
    itemCounts: { total: 2, completed: 0 },
    texts: [[undefined, ABOVE, BELOW]],
  });
  for (const itemId of who.items) {
    await launchItem(t.db, { ...who, itemId });
  }
  const after = await seen();
  expect(after.itemCounts).toEqual({ total: 2, completed: 2 });
  expect(after.completedAt).toBeInstanceOf(Date);
});

it('keeps them when a save does not say them, and takes them away for null', async () => {
  await save(0, ABOVE, BELOW);
  expect(await save(1)).toMatchObject({ status: 'saved', counts: null });
  expect(await stored()).toEqual([[null, ABOVE, BELOW]]);
  await save(1, null, null);
  expect(await stored()).toEqual([[null, null, null]]);
});

it('copies them with the course', async () => {
  await save(0, ABOVE, BELOW);
  const copy = await copyCourse(t.db, unnamed(who.organisationId), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw Error('Missing copy');
  }
  expect(await stored(copy.course.id)).toEqual([[null, ABOVE, BELOW]]);
});

it('takes a text away with its lesson, and brings both back', async () => {
  await save(0, ABOVE, BELOW);
  const [first, second] = who.items;
  await save(1, undefined, undefined, [first]);
  expect(await stored()).toEqual([[null, BELOW]]);
  const place = {
    ...{ courseId: who.courseId, itemId: second },
    removal: await removalOf(t.db, second),
    wasPublished: true,
  };
  const back = await restoreItem(t.db, unnamed(who.organisationId), place);
  expect(back).toMatchObject({ status: 'restored' });
  expect(await stored()).toEqual([[null, ABOVE, BELOW]]);
});

it.each(['', 'x'.repeat(1001)])('cannot be stored empty or too long', async (text) => {
  const lesson = eq(courseItems.id, who.items[0]);
  await expect(t.db.update(courseItems).set({ textAbove: text }).where(lesson)).rejects.toThrow();
  await expect(
    t.db.update(courseModules).set({ textBelow: text }).where(eq(courseModules.id, who.module.id)),
  ).rejects.toThrow();
});
