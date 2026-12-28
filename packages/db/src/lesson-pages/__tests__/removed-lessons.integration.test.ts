import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { deleteOldItems } from '../../courses/modules/index.js';
import { restoreCourse } from '../../courses/restore.js';
import { courseItems } from '../../schema.js';
import { findLessonPicture, findPage, savePage } from '../index.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const DRAFT = { published: false, kind: null, contentUrl: null, completionRule: null } as const;

/** A page whose lesson was taken out of its course this many days ago. */
async function removedLesson(days = 0) {
  const page = await seedPage(t.db, org);
  const courseId = await seedCourse(t.db, org, DRAFT);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const itemId = await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId: page.pageId });
  const removedAt = sql`now() - make_interval(days => ${days})`;
  await t.db
    .update(courseItems)
    .set({ moduleId: null, removedAt })
    .where(eq(courseItems.id, itemId));
  return { ...page, courseId, itemId };
}
type Removed = Awaited<ReturnType<typeof removedLesson>>;

const isFound = async ({ pageId, pictureId }: Removed) => ({
  page: (await findPage(t.db, org, pageId)) !== undefined,
  picture: (await findLessonPicture(t.db, org, pictureId)) !== undefined,
});
const FOUND = { page: true, picture: true };
const NOT_FOUND = { page: false, picture: false };
const remove = ({ courseId }: Removed) => deleteCourse(t.db, unnamed(org), courseId);
const bringBack = ({ courseId }: Removed) => restoreCourse(t.db, unnamed(org), courseId);
async function cleanUp({ itemId }: Removed) {
  await deleteOldItems(t.db, (_one, error) => expect(error).toBeUndefined());
  expect(await t.db.$count(courseItems, eq(courseItems.id, itemId))).toBe(0);
}

describe('the page of a lesson that was taken out', () => {
  it('refuses a late edit even while the course is still a draft', async () => {
    const { pageId } = await removedLesson();
    const before = await findPage(t.db, org, pageId);
    const late = { doc: pageDoc('Stale draft'), pictureIds: [] };
    const page = { id: pageId, revision: 1 };
    expect(await savePage(t.db, org, page, late)).toEqual({ status: 'live' });
    expect(await findPage(t.db, org, pageId)).toEqual(before);
  });

  it('locks the course before deleting a lesson, as permanent course deletion does', async () => {
    const lesson = await removedLesson(31);
    await remove(lesson);
    await t.db.transaction(async (tx) => {
      await tx.execute(sql`create function check_course_lock() returns trigger language plpgsql as $$
        begin
          if not exists (select 1 from pg_locks where pid = pg_backend_pid() and granted
            and relation = 'courses'::regclass and mode = 'RowShareLock')
          then raise 'course not locked'; end if;
          return old;
        end $$`);
      await tx.execute(sql`create trigger check_course_lock before delete on course_items
        for each row execute function check_course_lock()`);
      const deleted = await deleteOldItems(tx, (_one, error) => {
        throw error;
      });
      expect(deleted).toBe(1);
      await tx.execute(sql`drop function check_course_lock() cascade`);
    });
  });

  it('is found while its course is there, and hidden with it', async () => {
    const lesson = await removedLesson();
    expect(await isFound(lesson)).toEqual(FOUND);
    await remove(lesson);
    expect(await isFound(lesson)).toEqual(NOT_FOUND);
    await bringBack(lesson);
    expect(await isFound(lesson)).toEqual(FOUND);
  });

  it('stays out of reach once its course is gone for good', async () => {
    const lesson = await removedLesson();
    await remove(lesson);
    const deletion = await stored.deletion(t.db, lesson.courseId);
    expect(await deleteCourseForGood(t.db, unnamed(org), lesson.courseId, deletion)).toBe(
      'deleted',
    );
    expect(await isFound(lesson)).toEqual(NOT_FOUND);
  });

  it('stays out of reach when the lesson goes for good before its deleted course', async () => {
    const lesson = await removedLesson(31);
    await remove(lesson);
    await cleanUp(lesson);
    expect(await isFound(lesson)).toEqual(NOT_FOUND);
    await bringBack(lesson);
    expect(await isFound(lesson)).toEqual(NOT_FOUND);
  });

  it('is not written any more once the lesson is gone for good', async () => {
    const lesson = await removedLesson(31);
    await cleanUp(lesson);
    const late = { doc: pageDoc('Late'), pictureIds: [] };
    const page = { id: lesson.pageId, revision: 1 };
    expect((await savePage(t.db, org, page, late)).status).toBe('not_found');
  });
});
