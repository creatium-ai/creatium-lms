import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { deleteCourse } from '../../courses/delete.js';
import { restoreCourse } from '../../courses/restore.js';
import { lessonPages, lessonPageVersions, lessonPictures, organisations } from '../../schema.js';
import {
  findLessonPicture,
  findPageVersion,
  pageVersions,
  savePage,
  sweepPages,
} from '../index.js';

let t: OpenTestDb;
let org: string;
let pageId: string;
let pictureId: string;
let courseId: string;
let versionId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(organisations);
  org = await seedOrganisation(t.db);
  ({ pageId, pictureId } = await seedPage(t.db, org));
  const page = { doc: pageDoc('Second'), pictureIds: [] };
  await savePage(t.db, org, { id: pageId, revision: 1 }, page);
  versionId = (await pageVersions(t.db, org, pageId))![0].id;
  courseId = await seedCourse(t.db, org, {
    kind: null,
    contentUrl: null,
    completionRule: null,
    hasModules: true,
  });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
});

const version = () => findPageVersion(t.db, org, pageId, versionId);
const picture = () => findLessonPicture(t.db, org, pictureId);

it('sweeps an expired version only after its deleted course is restored', async () => {
  const actor = unnamed(org);
  const storedVersion = () => t.db.$count(lessonPageVersions, eq(lessonPageVersions.id, versionId));
  await deleteCourse(t.db, actor, courseId);
  await t.db
    .update(lessonPageVersions)
    .set({ keptAt: sql`now() - interval '91 days'` })
    .where(eq(lessonPageVersions.id, versionId));
  await sweepPages(t.db);
  expect(await storedVersion()).toBe(1);
  await restoreCourse(t.db, actor, courseId);
  await sweepPages(t.db);
  expect(await storedVersion()).toBe(0);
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
