import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { expireRemovedLessons, seedInModules } from '../../__tests__/course-item-seeds.js';
import { LINK_CONTENT, seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { DAYS_AGO, FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { copyCourse } from '../../courses/copy/index.js';
import { findCourseModules, saveCourseModules } from '../../courses/modules/index.js';
import * as schema from '../../schema.js';
import { claimLessonFileGarbage } from '../index.js';

const { attempts, courseItems } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const OLD = { unusedSince: DAYS_AGO } as unknown as { unusedSince: Date };

let t: OpenTestDb;
let org: string;
let files: string[];

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  files = [];
  for (let at = 0; at < 3; at += 1) {
    files.push(await seedLessonFile(t.db, org));
  }
});
afterAll(() => t.close());

const content = (moreFileIds: string[] | undefined, fileId = files[0]) => ({
  kind: 'file' as const,
  contentUrl: null,
  completionRule: moreFileIds?.length ? ('on_open' as const) : ('on_confirm' as const),
  fileId,
  ...(moreFileIds && { moreFileIds }),
});
const save = (
  courseId: string,
  moreFileIds: string[] | undefined,
  { revision = 0, id, fileId }: { revision?: number; id?: string; fileId?: string } = {},
) => {
  const item = { id, title: 'Papers', description: null, content: content(moreFileIds, fileId) };
  const modules = [{ title: 'One', items: [item] }];
  return saveCourseModules(t.db, unnamed(org), { courseId, revision, modules });
};
const itemOf = async (courseId: string) => {
  const [item] = await t.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));
  return item;
};
const swept = async (...ids: string[]) => {
  const taken = (await claimLessonFileGarbage(t.db, 1000)).map(({ id }) => id);
  return ids.filter((id) => taken.includes(id));
};

describe('a lesson with several files', () => {
  it('keeps them in the order they were sent, and another order is a change', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const [first, second, third] = files;
    expect(await save(courseId, [third, second])).toMatchObject({ status: 'saved' });
    const { id, ...item } = await itemOf(courseId);
    expect(item).toMatchObject({ fileId: first, moreFileIds: [third, second] });
    await save(courseId, [second, third], { revision: 1, id });
    expect((await itemOf(courseId)).moreFileIds).toEqual([second, third]);
    const read = await findCourseModules(t.db, org, courseId);
    expect([...read!.files.lessonFiles.keys()].sort()).toEqual([...files].sort());
  });

  it('keeps the others for a page that only knows the first, and lets go of them when told', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [files[1]]);
    const { id } = await itemOf(courseId);
    await save(courseId, undefined, { revision: 1, id });
    const kept = { moreFileIds: [files[1]], completionRule: 'on_open' };
    expect(await itemOf(courseId)).toMatchObject(kept);
    expect(await save(courseId, [], { revision: 2, id })).toMatchObject({ status: 'saved' });
    const alone = { moreFileIds: [], completionRule: 'on_confirm' };
    expect(await itemOf(courseId)).toMatchObject(alone);
  });

  it('refuses a file of another company, wherever it stands', async () => {
    const theirs = await seedLessonFile(t.db, await seedOrganisation(t.db));
    const courseId = await seedCourse(t.db, org, EMPTY);
    const refused = { status: 'no_such_file', fileId: theirs };
    expect(await save(courseId, [files[1], theirs])).toEqual(refused);
  });

  it('keeps every file from the clean-up, also in a copy of the course', async () => {
    const old = [await seedLessonFile(t.db, org, OLD), await seedLessonFile(t.db, org, OLD)];
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [old[0]]);
    const copied = await copyCourse(t.db, unnamed(org), courseId);
    expect(copied).toHaveProperty('course.id');
    await t.db.delete(courseItems).where(eq(courseItems.courseId, courseId));
    expect(await swept(...old)).toEqual([old[1]]);
  });

  it('lets go of all its files once it is out of the course for good', async () => {
    const item = { ...FILE_ITEM, fileId: files[0], moreFileIds: [files[1]] };
    const link = { ...LINK_CONTENT, title: 'Link' };
    const made = await seedInModules(t.db, org, [{ ...item, completionRule: 'on_open' }, link]);
    const { courseId, id: enrolmentId, items } = made;
    const attempt = { organisationId: org, enrolmentId, itemId: items[0], number: 2 };
    await t.db.insert(attempts).values(attempt);
    const gone = { removedAt: new Date(), moduleId: null };
    await t.db.update(courseItems).set(gone).where(eq(courseItems.id, items[0]));
    expect(await expireRemovedLessons(t.db, courseId)).toEqual({ deleted: 0, released: 1 });
    const [left] = await t.db.select().from(courseItems).where(eq(courseItems.id, items[0]));
    expect(left).toMatchObject({ fileId: null, moreFileIds: [] });
  });

  it('is the only kind that can have them', async () => {
    const { items } = await seedInModules(t.db, org, [{ ...LINK_CONTENT, title: 'Link' }]);
    const change = t.db
      .update(courseItems)
      .set({ moreFileIds: [files[0]] })
      .where(eq(courseItems.id, items[0]));
    await expect(change).rejects.toMatchObject({
      cause: { constraint: 'course_items_more_files_fit' },
    });
  });
});
