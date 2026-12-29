import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule, storedModules } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { copyCourse } from '../../courses/copy/index.js';
import { saveCourseModules } from '../../courses/modules/index.js';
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
  type WrittenPage,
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

async function replaceWith(revision: number, page: WrittenPage) {
  const added = await addPage(t.db, org, page, author);
  if (added.status !== 'saved') {
    throw new Error(added.status);
  }
  const next = added.page.id;
  expect(await change(revision, next)).toMatchObject({ status: 'saved' });
  return next;
}

it('keeps each live edit by the same writer, including the words before a restore', async () => {
  const edited = pageDoc('Third');
  const current = await replaceWith(0, { doc: edited, pictureIds: [] });
  const restored = (await version(current))!;
  const next = await replaceWith(1, { doc: restored, pictureIds: [pictureId] });
  const kept = (await pageVersions(t.db, org, next))!;
  const read = kept.map(({ id }) => findPageVersion(t.db, org, next, id));
  expect(await Promise.all(read)).toEqual([edited, pageDoc('Second'), restored]);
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

it.each([
  ['course', 'removes'],
  ['library', 'removes'],
  ['course', 'replaces'],
  ['library', 'replaces'],
])('keeps history on the shared page when the %s %s it', async (from, action) => {
  await t.db.update(schema.courses).set({ published: false });
  const [shared] = await t.db
    .insert(schema.libraryItems)
    .values({ ...PAGE_ITEM, organisationId: org, pageId })
    .returning();
  const next = action === 'replaces' ? (await seedPage(t.db, org)).pageId : undefined;
  if (from === 'course') {
    expect(await change(0, next)).toMatchObject({ status: 'saved' });
  } else {
    const changes = { content: next ? { ...content, pageId: next } : LINK_CONTENT };
    expect(await updateLibraryItem(t.db, unnamed(org), shared.id, changes)).toMatchObject({
      pageId: next ?? null,
    });
  }
  expect(await version()).toBeDefined();
  if (next) {
    expect(await pageVersions(t.db, org, next)).toEqual([]);
  }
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
  expect(await t.db.$count(lessonPageVersions, eq(lessonPageVersions.pageId, next))).toBe(50);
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
  await updateLibraryItem(t.db, unnamed(org), library.id, { content: LINK_CONTENT });
  expect(await pageVersions(t.db, org, id)).toEqual([]);
});
