import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { removalOf } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import {
  copyCourse,
  findCourseModules,
  findMyOutline,
  launchItem,
  restoreItem,
  saveCourseModules,
} from '../../index.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const opened = { completionRule: 'on_open' } as const;
const course = async () => seedInModules(t.db, await seedOrganisation(t.db), [opened, opened]);
const launch = (who: InModules, index: number) =>
  launchItem(t.db, { ...who, itemId: who.items[index] });

function save(who: InModules, revision: number, marks: boolean[]) {
  const items = marks.map((optional, i) => ({
    id: who.items[i],
    title: 'Part ' + i,
    description: null,
    optional,
  }));
  return saveCourseModules(t.db, unnamed(who.organisationId), {
    courseId: who.courseId,
    revision,
    modules: [{ id: who.module.id, title: 'Practice', items }],
  });
}

it('restores an optional lesson in a published course with its setting intact', async () => {
  const who = await course();
  await save(who, 0, [false, true]);
  await save(who, 1, [false]);
  const itemId = who.items[1];
  const back = await restoreItem(t.db, unnamed(who.organisationId), {
    courseId: who.courseId,
    itemId,
    removal: await removalOf(t.db, itemId),
    wasPublished: true,
  });
  expect(back).toMatchObject({
    status: 'restored',
    course: { modules: [{ items: [{ optional: false }, { id: itemId, optional: true }] }] },
  });
});

it('records optional work without awarding credit or delaying completion', async () => {
  const who = await course();
  await save(who, 0, [true, false]);
  await launch(who, 0);
  const itemCounts = { total: 1, completed: 0 };
  expect(await findMyOutline(t.db, who)).toMatchObject({
    outline: {
      course: {
        itemCounts: { ...itemCounts, optional: 1 },
        attempt: { progress: 0 },
        completedAt: null,
      },
      itemCounts,
      modules: [{ items: [{ optional: true, state: 'completed' }, { state: 'not_started' }] }],
    },
  });
  await launch(who, 1);
  expect(await findMyOutline(t.db, who)).toMatchObject({
    outline: {
      course: { state: 'completed' },
      itemCounts: { total: 1, completed: 1 },
    },
  });
});

it('settles the edit once and keeps the original completion after a reversal', async () => {
  const who = await course();
  await launch(who, 0);
  expect(await save(who, 0, [false, true])).toMatchObject({ finished: 1 });
  const result = await findMyOutline(t.db, who);
  if (result.status !== 'found') {
    throw Error(result.status);
  }
  const { completedAt } = result.outline.course;
  expect(completedAt).toBeInstanceOf(Date);
  expect(await save(who, 0, [true, true])).toEqual({ status: 'modules_changed' });
  await save(who, 1, [false, false]);
  expect(await findMyOutline(t.db, who)).toMatchObject({
    outline: {
      course: { completedAt },
      itemCounts: { total: 2, completed: 1 },
    },
  });
});

it('refuses to remove the only required lesson and copies both marks', async () => {
  const who = await course();
  await save(who, 0, [true, false]);
  expect(await save(who, 1, [true])).toEqual({ status: 'required_lesson' });
  const copy = await copyCourse(t.db, unnamed(who.organisationId), who.courseId);
  if (!copy || copy === 'copy_deleted') {
    throw Error('Missing copy');
  }
  expect(await findCourseModules(t.db, who.organisationId, copy.course.id)).toMatchObject({
    modules: [{ items: [{ optional: true }, { optional: false }] }],
  });
});

it('cannot complete with zero required lessons even for invalid stored data', async () => {
  const who = await seedInModules(t.db, await seedOrganisation(t.db), [
    { ...opened, optional: true },
  ]);
  await launch(who, 0);
  expect(await findMyOutline(t.db, who)).toMatchObject({
    outline: {
      course: { completedAt: null, attempt: { progress: 0 } },
      itemCounts: { total: 0, completed: 0 },
    },
  });
});
