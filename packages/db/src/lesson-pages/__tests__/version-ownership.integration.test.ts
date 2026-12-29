import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule, storedModules } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { copyCourse } from '../../courses/copy/index.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { deleteCourse } from '../../courses/delete.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { restoreCourse } from '../../courses/restore.js';
import { addLibraryItem, updateLibraryItem } from '../../library/index.js';
import * as schema from '../../schema.js';
import {
  addPage,
  findLessonPicture,
  findMyLessonPicture,
  findPageVersion,
  pageVersions,
  savePage,
  sweepPages,
} from '../index.js';

const { lessonPages, lessonPageVersions, lessonPictures, organisations } = schema;
const { title, ...content } = PAGE_ITEM;
let t: OpenTestDb;
let org: string;
let pageId: string;
let pictureId: string;
let courseId: string;
let moduleId: string;
let itemId: string;
let versionId: string;
let author: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(organisations);
  org = await seedOrganisation(t.db);
  ({ pageId, pictureId } = await seedPage(t.db, org));
  const page = { doc: pageDoc('Second'), pictureIds: [] };
  author = await seedPerson(t.db, org);
  await savePage(t.db, org, { id: pageId, revision: 1 }, page, author);
  versionId = (await pageVersions(t.db, org, pageId))![0].id;
  courseId = await seedCourse(t.db, org, {
    hasModules: true,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  moduleId = module.id;
  itemId = await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
});

const version = (id = pageId) => findPageVersion(t.db, org, id, versionId);
const picture = () => findLessonPicture(t.db, org, pictureId);
const change = (revision: number, next?: string) => {
  const item = { id: itemId, title, description: null, content: { ...content, pageId: next } };
  const modules = [{ id: moduleId, title: 'First', items: next ? [item] : [] }];
  return saveCourseModules(t.db, unnamed(org), { courseId, revision, modules });
};

it('carries earlier versions and the published words to the new page, even after sweeping', async () => {
  const next = (await seedPage(t.db, org, 'Third')).pageId;
  expect(await change(0, next)).toMatchObject({ status: 'saved' });
  expect(await version()).toBeUndefined();
  await t.db
    .update(lessonPages)
    .set({ updatedAt: new Date(0) })
    .where(eq(lessonPages.id, pageId));
  expect((await sweepPages(t.db)).pages).toBe(1);
  const kept = await pageVersions(t.db, org, next);
  expect(kept).toHaveLength(2);
  expect(await version(next)).toEqual(pageDoc('Real words', [pictureId]));
  expect(await findPageVersion(t.db, org, next, kept![0].id)).toEqual(pageDoc('Second'));
});

it('groups repeated live edits by the same writer and keeps the earlier history', async () => {
  for (const revision of [0, 1]) {
    const doc = pageDoc('More ' + revision);
    const added = await addPage(t.db, org, { doc, pictureIds: [] }, author);
    if (added.status !== 'saved') {
      throw new Error(added.status);
    }
    const next = added.page.id;
    expect(await change(revision, next)).toMatchObject({ status: 'saved' });
    expect(await pageVersions(t.db, org, next)).toMatchObject([{ id: versionId }]);
  }
});

it('removes the versions when the lesson is removed', async () => {
  await t.db.update(schema.courses).set({ published: false });
  expect(await change(0)).toMatchObject({ status: 'saved' });
  expect(await t.db.$count(lessonPageVersions)).toBe(0);
});

it('keeps pictures for authors only, then sweeps them with the expired version', async () => {
  const userId = await seedPerson(t.db, org);
  const mine = { organisationId: org, userId, courseId };
  await t.db.insert(schema.enrolments).values(mine);
  await t.db.update(lessonPictures).set({ createdAt: new Date(0) });
  await sweepPages(t.db);
  expect(await picture()).toBeDefined();
  expect(await findMyLessonPicture(t.db, { ...mine, itemId, pictureId })).toBeUndefined();
  await t.db
    .update(lessonPageVersions)
    .set({ keptAt: sql`now() - interval '91 days'` })
    .where(eq(lessonPageVersions.id, versionId));
  expect((await sweepPages(t.db)).pictures).toBe(1);
  expect(await picture()).toBeUndefined();
});

it('keeps a picture of a deleted course hidden when its only version expires', async () => {
  await deleteCourse(t.db, unnamed(org), courseId);
  await t.db.update(lessonPictures).set({ createdAt: new Date(0) });
  await t.db
    .update(lessonPageVersions)
    .set({ keptAt: sql`now() - interval '91 days'` })
    .where(eq(lessonPageVersions.id, versionId));
  expect(await picture()).toBeUndefined();
  await sweepPages(t.db);
  expect(await picture()).toBeUndefined();
  const next = (await seedPage(t.db, org)).pageId;
  const page = { doc: pageDoc('Again', [pictureId]), pictureIds: [pictureId] };
  expect(await savePage(t.db, org, { id: next, revision: 1 }, page)).toEqual({
    status: 'no_such_picture',
  });
});

it('shows no picture of a deleted course through an expired version of another page', async () => {
  await t.db
    .update(lessonPages)
    .set({ pictureIds: [pictureId] })
    .where(eq(lessonPages.id, pageId));
  const other = (await seedPage(t.db, org, 'Other')).pageId;
  await t.db.insert(lessonPageVersions).values({
    organisationId: org,
    pageId: other,
    doc: pageDoc('Old', [pictureId]),
    pictureIds: [pictureId],
    keptAt: sql`now() - interval '91 days'`,
  });
  await deleteCourse(t.db, unnamed(org), courseId);
  expect(await picture()).toBeUndefined();
  await t.db
    .update(lessonPageVersions)
    .set({ keptAt: sql`now()` })
    .where(eq(lessonPageVersions.pageId, other));
  expect(await picture()).toBeDefined();
});

it.each(['course', 'library'])(
  'keeps the history of a page the %s gives up while the other has it',
  async (from) => {
    await t.db.update(schema.courses).set({ published: false });
    const [shared] = await t.db
      .insert(schema.libraryItems)
      .values({ ...PAGE_ITEM, organisationId: org, pageId })
      .returning();
    if (from === 'course') {
      expect(await change(0)).toMatchObject({ status: 'saved' });
    } else {
      await updateLibraryItem(t.db, unnamed(org), shared.id, {
        content: { kind: 'link', contentUrl: 'https://example.test', completionRule: 'on_confirm' },
      });
    }
    expect(await version()).toBeDefined();
  },
);

it('hides versions and pictures of a deleted course, and erases them after it is gone for good', async () => {
  const actor = unnamed(org);
  await deleteCourse(t.db, actor, courseId);
  expect(await pageVersions(t.db, org, pageId)).toBeUndefined();
  expect(await version()).toBeUndefined();
  expect(await picture()).toBeUndefined();
  const page = { doc: pageDoc('Hidden', [pictureId]), pictureIds: [pictureId] };
  const next = (await seedPage(t.db, org)).pageId;
  expect(await savePage(t.db, org, { id: next, revision: 1 }, page)).toEqual({
    status: 'no_such_picture',
  });
  await restoreCourse(t.db, actor, courseId);
  expect(await version()).toBeDefined();
  expect(await picture()).toBeDefined();
  await deleteCourse(t.db, actor, courseId);
  await deleteCourseForGood(t.db, actor, courseId, await stored.deletion(t.db, courseId));
  expect(await version()).toBeUndefined();
  expect(await picture()).toBeUndefined();
  expect(await savePage(t.db, org, { id: next, revision: 1 }, page)).toEqual({
    status: 'no_such_picture',
  });
  await t.db.update(lessonPages).set({ updatedAt: new Date(0) });
  await t.db.update(lessonPictures).set({ createdAt: new Date(0) });
  await sweepPages(t.db);
  expect(await t.db.$count(lessonPageVersions)).toBe(0);
  expect(await t.db.$count(lessonPictures, eq(lessonPictures.id, pictureId))).toBe(0);
});

it('keeps the published words when the new page already has 50 newer versions', async () => {
  const next = (await seedPage(t.db, org, 'Third')).pageId;
  const kept = { doc: pageDoc('Draft'), keptAt: sql`now() - interval '1 minute'` };
  await t.db
    .insert(lessonPageVersions)
    .values(Array.from({ length: 50 }, () => ({ organisationId: org, pageId: next, ...kept })));
  await t.db
    .update(lessonPages)
    .set({ updatedAt: sql`now() - interval '60 days'` })
    .where(eq(lessonPages.id, pageId));
  expect(await change(0, next)).toMatchObject({ status: 'saved' });
  const versions = await pageVersions(t.db, org, next);
  expect(versions).toHaveLength(50);
  const last = versions!.at(-1)!;
  expect(await findPageVersion(t.db, org, next, last.id)).toEqual(pageDoc('Second'));
});

it('starts separate histories on course and library copies', async () => {
  const copy = await copyCourse(t.db, unnamed(org), courseId);
  if (!copy || typeof copy === 'string') {
    throw new Error('Course copy failed');
  }
  const [item] = await storedModules.itemsOf(t.db, copy.course.id);
  const library = await addLibraryItem(t.db, unnamed(org), {
    title,
    description: null,
    thumbnailUrl: null,
    content: { ...content, pageId },
  });
  if (typeof library === 'string') {
    throw new Error(library);
  }
  for (const id of [item.pageId, library.pageId]) {
    expect(await pageVersions(t.db, org, id!)).toEqual([]);
  }
  expect(await version()).toBeDefined();
  const id = library.pageId!;
  await savePage(t.db, org, { id, revision: 1 }, { doc: pageDoc('Library'), pictureIds: [] });
  expect(await pageVersions(t.db, org, id)).toHaveLength(1);
  await updateLibraryItem(t.db, unnamed(org), library.id, {
    content: { kind: 'link', contentUrl: 'https://example.test', completionRule: 'on_confirm' },
  });
  expect(await pageVersions(t.db, org, id)).toEqual([]);
});
