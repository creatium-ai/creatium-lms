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
