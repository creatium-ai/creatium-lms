import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { LINK_ITEM, seedItem, seedModule, storedModules } from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { lessonPageVersions, libraryItems } from '../../../schema.js';
import { saveCourseModules } from '../index.js';

let t: OpenTestDb;
let org: string;
const { title: _title, ...content } = PAGE_ITEM;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

async function lesson(previous?: string) {
  const courseId = await seedCourse(t.db, org, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
    hasModules: true,
  });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const old = previous ? { ...PAGE_ITEM, pageId: previous } : LINK_ITEM;
  const id = await seedItem(t.db, module, 0, old);
  return async (pageId: string | null) => {
    const next = pageId ? { ...content, pageId } : LINK_CONTENT;
    const items = [{ id, title: 'Renamed', description: null, content: next }];
    const modules = [{ id: module.id, title: 'Module 1', items }];
    const result = await saveCourseModules(t.db, unnamed(org), { courseId, revision: 0, modules });
    expect(result.status).toBe('saved');
    const [item] = await storedModules.itemsOf(t.db, courseId);
    expect(item.title).toBe('Renamed');
    return item.pageId;
  };
}

const history = (pageId: string) =>
  t.db
    .select()
    .from(lessonPageVersions)
    .where(eq(lessonPageVersions.pageId, pageId))
    .orderBy(lessonPageVersions.id);

it.each(['a link', 'the same page'])(
  'leaves history untouched when the lesson had %s',
  async (was) => {
    const { pageId } = await seedPage(t.db, org);
    const save = await lesson(was === 'a link' ? undefined : pageId);
    const page = { organisationId: org, pageId };
    // With no histories to combine, even expired versions wait for the regular cleanup.
    await t.db
      .insert(lessonPageVersions)
      .values([page, { ...page, keptAt: new Date(0), doc: pageDoc('Expired') }]);
    const before = await history(pageId);
    expect(await save(pageId)).toBe(pageId);
    expect(await history(pageId)).toEqual(before);
  },
);

it('removes the page history when the lesson becomes a link', async () => {
  const { pageId } = await seedPage(t.db, org);
  const save = await lesson(pageId);
  const page = { organisationId: org, pageId };
  await t.db
    .insert(lessonPageVersions)
    .values([page, { ...page, keptAt: new Date(), doc: pageDoc('Earlier') }]);
  expect(await save(null)).toBeNull();
  expect(await history(pageId)).toEqual([]);
});

it('moves the lesson history to its own copy when the replacement belongs to the library', async () => {
  const previous = await seedPage(t.db, org, 'Before');
  const save = await lesson(previous.pageId);
  const { pageId } = await seedPage(t.db, org, 'After');
  await t.db.insert(libraryItems).values({ ...PAGE_ITEM, organisationId: org, pageId });
  const copy = await save(pageId);
  expect(copy).not.toBe(pageId);
  expect(await history(copy!)).toMatchObject([{ doc: pageDoc('Before', [previous.pictureId]) }]);
  expect(await history(pageId)).toEqual([]);
  expect(await history(previous.pageId)).toEqual([]);
});
