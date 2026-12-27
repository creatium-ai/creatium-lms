import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { findPage, savePage } from '../../lesson-pages/index.js';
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
  return page;
}

async function added(pageId: string) {
  const item = { title, description: null, thumbnailUrl: null, content: { ...PAGE, pageId } };
  const stored = await addLibraryItem(t.db, unnamed(org), item);
  if (stored === 'no_such_tool') {
    throw new Error('a page needs no tool');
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
