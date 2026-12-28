import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage, seedPicture } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type Transaction } from '../../audit.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { restoreCourse } from '../../courses/restore.js';
import * as schema from '../../schema.js';
import {
  addPage,
  findLessonPicture,
  findPage,
  haveAllPages,
  pageRevisions,
  savePage,
} from '../index.js';

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type Seeded = Awaited<ReturnType<typeof seedPage>>;

async function courseWith(pageId: string): Promise<string> {
  const draft = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
  const courseId = await seedCourse(t.db, org, draft);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
  return courseId;
}
async function inDeletedCourse() {
  const page = await seedPage(t.db, org);
  const courseId = await courseWith(page.pageId);
  expect(await deleteCourse(t.db, unnamed(org), courseId)).toBe('deleted');
  return { ...page, courseId };
}

const written = (pictureIds: string[] = []) => ({ doc: pageDoc('New', pictureIds), pictureIds });
const save = async (id: string, pictureIds?: string[]) =>
  (await savePage(t.db, org, { id, revision: 1 }, written(pictureIds))).status;
const add = async (pictureId: string) => (await addPage(t.db, org, written([pictureId]))).status;

/** Every way to come to a page, and to the picture in it. */
const reached = async ({ pageId, pictureId }: Seeded) => ({
  read: (await findPage(t.db, org, pageId)) !== undefined,
  named: await haveAllPages(t.db, org, [pageId]),
  revision: (await pageRevisions(t.db, org, [pageId])).has(pageId),
  picture: (await findLessonPicture(t.db, org, pictureId)) !== undefined,
  pictureUsed: (await add(pictureId)) === 'saved',
  saved: (await save(pageId)) === 'saved',
});
const every = (is: boolean) => ({
  read: is,
  named: is,
  revision: is,
  picture: is,
  pictureUsed: is,
  saved: is,
});

describe('the page of a deleted course', () => {
  it('is out of reach, and so is its picture', async () => {
    expect(await reached(await inDeletedCourse())).toEqual(every(false));
  });

  it('is answered as a page that nobody has', async () => {
    const { pageId } = await inDeletedCourse();
    expect(await save(pageId)).toBe('not_found');
    expect(await save(randomUUID())).toBe('not_found');
  });

  it('is back with the course, with the words it had', async () => {
    const page = await inDeletedCourse();
    expect(await save(page.pageId)).toBe('not_found');
    await restoreCourse(t.db, unnamed(org), page.courseId);
    const { doc } = (await findPage(t.db, org, page.pageId)) ?? {};
    expect(doc).toEqual(pageDoc('Real words', [page.pictureId]));
    expect(await reached(page)).toEqual(every(true));
  });

  it('can be read for as long as the library has it, too', async () => {
    const page = await inDeletedCourse();
    const item = { ...PAGE_ITEM, organisationId: org, pageId: page.pageId };
    await t.db.insert(schema.libraryItems).values(item);
    expect(await reached(page)).toEqual(every(true));
  });
});

describe('the page of a course that was deleted for good', () => {
  async function ofGoneCourse() {
    const page = await inDeletedCourse();
    const deletion = await stored.deletion(t.db, page.courseId);
    const actor = unnamed(org);
    expect(await deleteCourseForGood(t.db, actor, page.courseId, deletion)).toBe('deleted');
    return page;
  }

  it('stays out of reach, and so does its picture', async () => {
    const page = await ofGoneCourse();
    expect(await reached(page)).toEqual(every(false));
    expect(await save(page.pageId)).toBe('not_found');
  });

  it('can be read for as long as the library has it', async () => {
    const page = await ofGoneCourse();
    const item = { ...PAGE_ITEM, organisationId: org, pageId: page.pageId };
    await t.db.insert(schema.libraryItems).values(item);
    expect(await reached(page)).toEqual(every(true));
    await t.db.delete(schema.libraryItems).where(eq(schema.libraryItems.pageId, page.pageId));
    expect(await findPage(t.db, org, page.pageId)).toBeUndefined();
  });
});

describe('a page and a picture that no deleted course has', () => {
  it('are found before a lesson names them', async () => {
    expect(await reached(await seedPage(t.db, org))).toEqual(every(true));
    const pictureId = await seedPicture(t.db, org);
    expect(await findLessonPicture(t.db, org, pictureId)).toBeDefined();
    expect(await add(pictureId)).toBe('saved');
  });

  it('are found in a course that is there', async () => {
    const page = await seedPage(t.db, org);
    await courseWith(page.pageId);
    expect(await reached(page)).toEqual(every(true));
  });
});

describe('the pictures of a page that is saved', () => {
  it('are refused when one of them is out of reach', async () => {
    const page = await seedPage(t.db, org);
    const { pictureId } = await inDeletedCourse();
    expect(await save(page.pageId, [page.pictureId, pictureId])).toBe('no_such_picture');
    expect(await save(page.pageId, [page.pictureId, await seedPicture(t.db, org)])).toBe('saved');
  });

  // Every page of the company is looked through, so once for each picture takes long.
  it('are looked for all at once, however many there are', async () => {
    const looksSoFar = async (tx: Transaction) => {
      const seen = await tx.execute<{ looks: number }>(
        sql`select (coalesce(seq_scan, 0) + coalesce(idx_scan, 0))::int as looks
          from pg_stat_xact_user_tables where relname = 'lesson_pages'`,
      );
      return seen.rows[0].looks;
    };
    const looks = async (count: number) => {
      const { pageId } = await seedPage(t.db, org);
      const ids = await Promise.all(Array.from({ length: count }, () => seedPicture(t.db, org)));
      return t.db.transaction(async (tx) => {
        const before = await looksSoFar(tx);
        const page = { id: pageId, revision: 1 };
        expect((await savePage(tx, org, page, written(ids))).status).toBe('saved');
        return (await looksSoFar(tx)) - before;
      });
    };
    expect(await looks(12)).toBe(await looks(2));
  });
});

it('shows a picture that a page elsewhere has as well', async () => {
  const { pictureId } = await inDeletedCourse();
  const copy = { organisationId: org, doc: pageDoc('Copy', [pictureId]), pictureIds: [pictureId] };
  await t.db.insert(schema.lessonPages).values(copy);
  expect(await findLessonPicture(t.db, org, pictureId)).toBeDefined();
  expect(await add(pictureId)).toBe('saved');
});
