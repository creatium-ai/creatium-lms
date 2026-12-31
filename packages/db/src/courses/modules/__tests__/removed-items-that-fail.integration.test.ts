import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { courseItems } from '../../../schema.js';
import { deleteOldItems } from '../index.js';

const DRAFT = { published: false, kind: null, contentUrl: null, completionRule: null } as const;

let t: OpenTestDb;
let course: { organisationId: string; courseId: string };
let moduleId: Awaited<ReturnType<typeof seedModule>>;
let failed: string[] = [];
beforeAll(async () => {
  t = await openTestDb();
  const organisationId = await seedOrganisation(t.db);
  course = { organisationId, courseId: await seedCourse(t.db, organisationId, DRAFT) };
  moduleId = await seedModule(t.db, course);
});
afterAll(() => t.close());
beforeEach(() => {
  failed = [];
});

/** A lesson that was taken out this many days ago. */
async function removedLesson(days: number, title = 'Old') {
  const id = await seedItem(t.db, moduleId, 0, { title });
  await takenOut([id], days);
  return id;
}
/** Notes in one statement, and so at one moment, when these were taken out. */
const takenOut = (ids: string[], days: number) =>
  t.db
    .update(courseItems)
    .set({ moduleId: null, removedAt: sql`now() - make_interval(days => ${days})` })
    .where(inArray(courseItems.id, ids));
const isThere = async (id: string) =>
  (await t.db.$count(courseItems, eq(courseItems.id, id))) === 1;
const cleanUp = (limit?: number) =>
  deleteOldItems(
    t.db,
    ({ itemId, ...where }) => {
      expect(where).toEqual(course);
      failed.push(itemId);
    },
    limit,
  );

/** Does this while no lesson named "Stuck" can be deleted. */
async function whileStuck(run: () => Promise<void>): Promise<void> {
  await t.db.execute(sql`create or replace function stuck() returns trigger language plpgsql as $$
    begin if old.title = 'Stuck' then raise 'stuck'; end if; return old; end $$`);
  await t.db.execute(
    sql`create trigger stuck before delete on course_items for each row execute function stuck()`,
  );
  try {
    await run();
  } finally {
    await t.db.execute(sql`drop trigger stuck on course_items`);
  }
}

describe('the clean-up of lessons, when some of them fail', () => {
  it('goes on after one, and names it', async () => {
    const [bad, good] = [await removedLesson(32, 'Stuck'), await removedLesson(31)];
    await whileStuck(async () => expect(await cleanUp()).toBe(1));
    expect(failed).toEqual([bad]);
    expect([await isThere(bad), await isThere(good)]).toEqual([true, false]);
    expect(await cleanUp()).toBe(1);
  });

  it.each([
    ['on days of their own', [40, 39, 38]],
    ['at the same moment', [40, 40, 40]],
  ])('gets past more than one run takes, taken out %s', async (_, days) => {
    const bad: string[] = [];
    for (const day of days) {
      bad.push(await removedLesson(day, 'Stuck'));
    }
    if (new Set(days).size === 1) {
      await takenOut(bad, 40);
    }
    const good = [await removedLesson(33), await removedLesson(32), await removedLesson(31)];
    await whileStuck(async () => {
      expect(await cleanUp(2)).toBe(2);
      expect(await Promise.all(good.map(isThere))).toEqual([false, false, true]);
      expect(failed.sort()).toEqual([...bad].sort());
      failed = [];
      expect(await cleanUp(2)).toBe(1);
      expect(failed.sort()).toEqual([...bad].sort());
    });
    expect(await Promise.all(good.map(isThere))).toEqual([false, false, false]);
    expect(await cleanUp()).toBe(3);
  });
});
