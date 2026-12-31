import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { deleteCourse } from '../../courses/delete.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { findPage, findPageVersion, pageVersions, savePage } from '../../lesson-pages/index.js';
import { lessonPages } from '../../schema.js';
import { addLibraryItem, updateLibraryItem } from '../index.js';

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const { title, ...PAGE } = PAGE_ITEM;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** The page of a lesson in a course nobody learns from yet, so its author can still write on it. */
async function lessonPage() {
  const page = await seedPage(t.db, org);
  const courseId = await seedCourse(t.db, org, { ...EMPTY, hasModules: true });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId: page.pageId });
  return { ...page, courseId };
}

const adding = (pageId: string, key?: string) =>
  addLibraryItem(t.db, unnamed(org), {
    key,
    title,
    description: null,
    thumbnailUrl: null,
    content: { ...PAGE, pageId },
  });

async function added(pageId: string, key?: string) {
  const stored = await adding(pageId, key);
  if (typeof stored === 'string') {
    throw new Error('it was refused');
  }
  return stored;
}

async function changedTo(itemId: string, pageId: string) {
  const changes = { content: { ...PAGE, pageId } };
  const stored = await updateLibraryItem(t.db, unnamed(org), itemId, changes);
  if (!stored || typeof stored === 'string') {
    throw new Error('there was nothing to change');
  }
  return stored;
}

const rewrite = (id: string | null, words: string) =>
  savePage(
    t.db,
    org,
    { id: id ?? randomUUID(), revision: 1 },
    { doc: pageDoc(words), pictureIds: [] },
  );
const wordsOf = async (id: string | null) => (await findPage(t.db, org, id ?? randomUUID()))?.doc;

describe('a page of the library', () => {
  it('returns the version that can be edited immediately after copying a shared page', async () => {
    const { id, updatedAt } = await added((await lessonPage()).pageId);
    const changes = { title: 'Edited' };
    const saved = await updateLibraryItem(t.db, unnamed(org), id, changes, updatedAt);
    expect(saved).toMatchObject({ id, ...changes });
  });

  it('is its own when it comes from a lesson, whichever of the two is written on', async () => {
    const { pageId, pictureId } = await lessonPage();
    const item = await added(pageId);

    expect(await rewrite(pageId, 'For the course')).toMatchObject({ status: 'saved' });
    expect(await wordsOf(item.pageId)).toEqual(pageDoc('Real words', [pictureId]));
    expect(await rewrite(item.pageId, 'For the library')).toMatchObject({ status: 'saved' });
    expect(await wordsOf(pageId)).toEqual(pageDoc('For the course'));
  });

  it('is its own too when an item is changed to the page of a lesson', async () => {
    const { pageId } = await lessonPage();
    const { id } = await added((await seedPage(t.db, org)).pageId);
    const { pageId: own } = await changedTo(id, pageId);
    await rewrite(pageId, 'For the course');
    expect(await wordsOf(own)).not.toEqual(pageDoc('For the course'));
  });

  it('is not shared by two items of the library', async () => {
    const { pageId } = await seedPage(t.db, org);
    const [first, second] = [await added(pageId), await added(pageId)];
    expect(first.pageId).toBe(pageId);
    expect(second.pageId).not.toBe(pageId);
  });

  it('stays the same one when its own item is saved with it again', async () => {
    const { pageId } = await seedPage(t.db, org);
    const { id, updatedAt } = await added(pageId);
    expect(await changedTo(id, pageId)).toMatchObject({ pageId, updatedAt });
  });
});

it('keeps earlier versions and the last words when a used library item gets a new page', async () => {
  const { pageId, pictureId } = await seedPage(t.db, org);
  const { id: libraryItemId } = await added(pageId);
  const courseId = await seedCourse(t.db, org, EMPTY);
  const modules = [{ title: 'One', items: [{ libraryItemId }] }];
  const saved = await saveCourseModules(t.db, unnamed(org), { courseId, revision: 0, modules });
  expect(saved.status).toBe('saved');
  expect(await rewrite(pageId, 'Before')).toMatchObject({ status: 'saved' });
  const { pageId: next } = await seedPage(t.db, org, 'After');
  expect(await changedTo(libraryItemId, next)).toMatchObject({ pageId: next, usedInCourses: 1 });
  const kept = (await pageVersions(t.db, org, next))!;
  const read = kept.map(({ id }) => findPageVersion(t.db, org, next, id));
  expect(await Promise.all(read)).toEqual([pageDoc('Before'), pageDoc('Real words', [pictureId])]);
  expect(await pageVersions(t.db, org, pageId)).toEqual([]);
});

const pages = () => t.db.$count(lessonPages);

it('does not add the page of a deleted course to the library', async () => {
  const { pageId, courseId } = await lessonPage();
  expect(await deleteCourse(t.db, unnamed(org), courseId)).toBe('deleted');
  const before = await pages();
  expect(await adding(pageId)).toBe('no_such_page');
  expect(await pages()).toBe(before);
});

it('does not add a page from a different organisation', async () => {
  const other = await seedOrganisation(t.db);
  const { pageId } = await seedPage(t.db, other);
  expect(await adding(pageId)).toBe('no_such_page');
});

it('a try that arrives again leaves no copy of a page behind', async () => {
  const { pageId } = await lessonPage();
  const key = randomUUID();
  const first = await added(pageId, key);
  expect(first.pageId).not.toBe(pageId);
  const before = await pages();

  expect(await added(pageId, key)).toMatchObject({ id: first.id, pageId: first.pageId });
  expect(await pages()).toBe(before);
});

describe('a change that is refused leaves no copy of a page behind', () => {
  const EARLIER = new Date('2026-01-01T00:00:00Z');

  it('when someone else changed the library item meanwhile', async () => {
    const { pageId } = await lessonPage();
    const { id } = await added((await seedPage(t.db, org)).pageId);
    const before = await pages();
    const changes = { content: { ...PAGE, pageId } };
    expect(await updateLibraryItem(t.db, unnamed(org), id, changes, EARLIER)).toBe(
      'changed_elsewhere',
    );
    expect(await pages()).toBe(before);
  });

  it('and what is stored already is no conflict, however long ago it was seen', async () => {
    const { pageId } = await seedPage(t.db, org);
    const { id } = await added(pageId);
    const changes = { title, content: { ...PAGE, pageId } };
    const stored = await updateLibraryItem(t.db, unnamed(org), id, changes, EARLIER);
    expect(stored).toMatchObject({ id, pageId });
  });

  it('when a course is not saved with an item of the library in it', async () => {
    const { id: libraryItemId } = await added((await seedPage(t.db, org)).pageId);
    const courseId = await seedCourse(t.db, org, { ...EMPTY, hasModules: true });
    const before = await pages();
    const items = [{ libraryItemId }, { id: randomUUID(), title, description: null }];
    const modules = [{ title: 'One', items }];
    const saved = await saveCourseModules(t.db, unnamed(org), { courseId, revision: 0, modules });
    expect(saved).toEqual({ status: 'unknown' });
    expect(await pages()).toBe(before);
  });
});
