import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { removalOf, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import {
  deleteOldItems,
  findCourseModules,
  listRemovedItems,
  restoreItem,
  saveCourseModules,
} from '../index.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false } as const;
const SECOND = 1000;
const DAYS_MS = 30 * 24 * 60 * 60 * SECOND;

let t: OpenTestDb;
beforeAll(async () => {
  // The database runs in this process, so it goes by this clock too.
  vi.useFakeTimers({ toFake: ['Date'] });
  t = await openTestDb();
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

it.each([
  ['UTC', '2026-02-20T12:00:00.000Z'],
  ['America/New_York', '2026-02-20T12:00:00.000Z'],
  ['America/New_York', '2026-10-20T12:00:00.000Z'],
])('a lesson is kept until the moment the list says, in %s from %s', async (zone, removed) => {
  const until = Date.parse(removed) + DAYS_MS;
  vi.setSystemTime(new Date(removed));
  await t.db.execute(sql`select set_config('timezone', ${zone}, false)`);
  const organisationId = await seedOrganisation(t.db);
  const courseId = await seedCourse(t.db, organisationId, EMPTY);
  const module = await seedModule(t.db, { organisationId, courseId });
  const [first, second] = [await seedItem(t.db, module, 0), await seedItem(t.db, module, 1)];
  const { revision } = (await findCourseModules(t.db, organisationId, courseId))!;
  const actor = unnamed(organisationId);
  await saveCourseModules(t.db, actor, { courseId, revision, modules: [] });

  const listed = async () =>
    (await listRemovedItems(t.db, { organisationId, courseId, limit: 10 }))!.items;
  const restore = async (itemId: string) => {
    const removal = await removalOf(t.db, itemId);
    return (await restoreItem(t.db, actor, { courseId, itemId, removal })).status;
  };
  const cleanUp = () =>
    deleteOldItems(t.db, (_one, error) => {
      throw error;
    });
  const keptUntil = new Date(until);
  expect(await listed()).toMatchObject([{ keptUntil }, { keptUntil }]);

  vi.setSystemTime(until - SECOND);
  expect(await cleanUp()).toBe(0);
  expect(await listed()).toHaveLength(2);
  expect(await restore(first)).toBe('restored');

  vi.setSystemTime(until + SECOND);
  expect(await listed()).toEqual([]);
  expect(await restore(second)).toBe('item_not_found');
  expect(await cleanUp()).toBe(1);
});
