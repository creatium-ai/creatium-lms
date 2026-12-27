import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, stored, unnamed } from '../../__tests__/course-seeds.js';
import { DAYS_AGO, FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { companyStorageBytes } from '../../company-storage.js';
import { setPublished } from '../../courses/authoring.js';
import { NO_CONTENT } from '../../courses/content-values.js';
import { copyCourse } from '../../courses/copy/index.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood, deleteOldCourses } from '../../courses/delete-for-good.js';
import { enrol } from '../../courses/enrolments.js';
import { findCourseModules, saveCourseModules } from '../../courses/modules/index.js';
import { restoreCourse } from '../../courses/restore.js';
import { addLibraryItem } from '../../library/index.js';
import { findMovedFile, readMovedFiles } from '../../move/files.js';
import { readMovedPage } from '../../move/read.js';
import * as schema from '../../schema.js';
import { claimLessonFileGarbage, lessonFileFor, lessonFilesById } from '../index.js';

const { courseItems, courses, lessonFiles, organisations } = schema;
const BYTES = 1000;

let t: OpenTestDb;
let org: string;
let fileId: string;
let courseId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  fileId = await seedLessonFile(t.db, org, { byteSize: BYTES });
  courseId = await courseWith(fileId);
});

/** A draft with one lesson, which is this file. */
async function courseWith(id: string): Promise<string> {
  const course = await seedCourse(t.db, org, { ...NO_CONTENT, hasModules: true, published: false });
  const module = await seedModule(t.db, { organisationId: org, courseId: course });
  await seedItem(t.db, module, 0, { ...FILE_ITEM, fileId: id });
  return course;
}
const content = (id: string) =>
  ({ kind: 'file', contentUrl: null, completionRule: 'on_confirm', fileId: id }) as const;
const lesson = (id: string) => ({ title: 'Rules', description: null, content: content(id) });
const saveIn = (course: string, id: string, revision = 0) =>
  saveCourseModules(t.db, unnamed(org), {
    courseId: course,
    revision,
    modules: [{ title: 'One', items: [lesson(id)] }],
  });
const newDraft = () => seedCourse(t.db, org, { ...NO_CONTENT, published: false });
const copied = async () =>
  ((await copyCourse(t.db, unnamed(org), courseId)) as { course: { id: string } }).course;
const remove = async (id = courseId) =>
  expect(await deleteCourse(t.db, unnamed(org), id)).toBe('deleted');
const restore = async (id = courseId) =>
  expect(await restoreCourse(t.db, unnamed(org), id)).toMatchObject({ status: 'restored' });
const removeForGood = async (id = courseId) =>
  expect(
    await deleteCourseForGood(t.db, unnamed(org), id, (await stored.deletion(t.db, id)) ?? ''),
  ).toBe('deleted');
const isFound = async () => (await lessonFilesById(t.db, org, [fileId])).has(fileId);
const rowOf = async () =>
  (await t.db.select().from(lessonFiles).where(eq(lessonFiles.id, fileId)))[0];
const swept = async () =>
  (await claimLessonFileGarbage(t.db, 1000)).some(({ id }) => id === fileId);
/** As if a day went by since a sweep first saw that nothing names it. */
const aDayLater = () =>
  t.db
    .update(lessonFiles)
    .set({ unusedSince: sql`case when unused_since is null then null else ${DAYS_AGO} end` })
    .where(eq(lessonFiles.id, fileId));
/** Whether the sweeps of today and of tomorrow leave it alone. */
async function isKept(): Promise<boolean> {
  const today = await swept();
  await aDayLater();
  return !today && !(await swept());
}
async function usedBytes(): Promise<number> {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, org));
  return bytes;
}

describe('the file of a deleted course', () => {
  beforeEach(() => remove());

  it('is kept, is not unused, and counts', async () => {
    expect(await isKept()).toBe(true);
    expect(await rowOf()).toMatchObject({ state: 'ready', unusedSince: null });
    expect(await usedBytes()).toBe(BYTES);
  });

  it('is found by nobody, and goes in no lesson or library', async () => {
    expect(await isFound()).toBe(false);
    expect(await saveIn(await newDraft(), fileId)).toMatchObject({ status: 'no_such_file' });
    const item = {
      title: 'Rules',
      description: null,
      category: null,
      thumbnailUrl: null,
      content: content(fileId),
    };
    expect(await addLibraryItem(t.db, unnamed(org), item)).toBe('no_such_file');
  });

  it('takes no other file in its place', async () => {
    const another = await seedLessonFile(t.db, org);
    expect(await saveIn(courseId, another)).toEqual({ status: 'not_found' });
    expect(await findCourseModules(t.db, org, courseId)).toBeUndefined();
  });

  it('is not copied', async () => {
    expect(await copyCourse(t.db, unnamed(org), courseId)).toBeUndefined();
    expect(await t.db.$count(courseItems, eq(courseItems.fileId, fileId))).toBe(1);
  });

  it('moves to another LMS with the course, which is deleted there too', async () => {
    expect((await readMovedFiles(t.db, org)).files).toMatchObject([{ of: 'file', id: fileId }]);
    expect(await findMovedFile(t.db, org, { of: 'file', id: fileId, path: '' })).toBeDefined();
    const rowsOf = async (table: string) => (await readMovedPage(t.db, org, table)).rows;
    expect(await rowsOf('courses')).toMatchObject([
      { id: courseId, deleted_at: expect.anything() },
    ]);
    expect(await rowsOf('course_items')).toMatchObject([{ file_id: fileId }]);
    expect(await rowsOf('lesson_files')).toMatchObject([{ id: fileId }]);
  });
});

describe('a file that something else names too', () => {
  it('is found while a course that is there has it', async () => {
    const copy = await copied();
    await remove();
    expect(await isFound()).toBe(true);
    expect(await saveIn(await newDraft(), fileId)).toMatchObject({ status: 'saved' });
    await removeForGood();
    expect([await isKept(), await isFound()]).toEqual([true, true]);
    expect(await t.db.$count(courses, eq(courses.id, copy.id))).toBe(1);
  });

  it.each([
    ['in the library', null],
    ['archived in the library', new Date()],
  ])('is found and kept while it is %s', async (_where, archivedAt) => {
    await seedLibraryItem(t.db, org, { ...content(fileId), archivedAt });
    await remove();
    expect(await isFound()).toBe(true);
    await removeForGood();
    expect([await isKept(), await isFound(), await usedBytes()]).toEqual([true, true, BYTES]);
  });

  it('is found by nobody once every course that has it is deleted', async () => {
    const copy = await copied();
    await remove();
    await remove(copy.id);
    expect(await isFound()).toBe(false);
    await removeForGood();
    expect([await isKept(), await isFound()]).toEqual([true, false]);
  });
});

describe('a restored course', () => {
  it('opens its file again, for its author and for who takes it', async () => {
    const { userId } = await seedEnrolment(t.db, org);
    await remove();
    expect(await isKept()).toBe(true);
    await restore();
    expect(await isFound()).toBe(true);
    const found = await findCourseModules(t.db, org, courseId);
    const [item] = found!.modules[0].items;
    expect(item).toMatchObject({ kind: 'file', fileId });

    const request = { organisationId: org, userId, courseId, itemId: item.id };
    expect(await setPublished(t.db, unnamed(org), courseId, true)).toMatchObject({
      status: 'updated',
    });
    expect(await lessonFileFor(t.db, request)).toBeUndefined();
    expect(await enrol(t.db, { organisationId: org, courseId, userId })).toMatchObject({
      status: 'enrolled',
    });
    expect(await lessonFileFor(t.db, request)).toMatchObject({ id: fileId });
  });

  it('cannot find its file gone: the database keeps a file that a lesson names', async () => {
    await remove();
    const gone = t.db.delete(lessonFiles).where(eq(lessonFiles.id, fileId));
    await expect(gone).rejects.toMatchObject({
      cause: { constraint: 'course_items_file_organisation_fk' },
    });
  });
});

describe('a course that is deleted for good', () => {
  it('leaves its file unused from then on, and it goes a day later', async () => {
    await remove();
    // However long the course was deleted.
    expect(await isKept()).toBe(true);
    await removeForGood();
    expect(await swept()).toBe(false);
    expect(await rowOf()).toMatchObject({ state: 'ready', unusedSince: expect.any(Date) });
    // Nor does anyone find it on that day.
    expect(await isFound()).toBe(false);
    expect(await saveIn(await newDraft(), fileId)).toMatchObject({ status: 'no_such_file' });
    expect(await usedBytes()).toBe(BYTES);
    await aDayLater();
    expect(await swept()).toBe(true);
    expect(await usedBytes()).toBe(0);
  });

  it('does so too when the clean-up takes it after its 30 days', async () => {
    await remove();
    const deletedAt = sql`now() - interval '31 days'`;
    await t.db.update(courses).set({ deletedAt }).where(eq(courses.id, courseId));
    expect(await deleteOldCourses(t.db, (_course, error) => expect(error).toBeUndefined())).toBe(1);
    expect(await swept()).toBe(false);
    await aDayLater();
    expect(await swept()).toBe(true);
  });
});
