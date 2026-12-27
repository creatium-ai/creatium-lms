import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { type Change, whileChanging } from '../../__tests__/while-changing.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { ownPages } from '../../lesson-pages/copy.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { addLibraryItem } from '../index.js';

// These need TEST_POSTGRES_URL: the in-process database has one connection, so nobody ever waits.
const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const { courseItems, lessonPages, libraryItems } = schema;
const { title, ...PAGE } = PAGE_ITEM;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two that name one page at the same moment', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;
  let pages: string[];

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'own_pages');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());
  beforeEach(async () => {
    await db.delete(schema.organisations);
    org = await seedOrganisation(db);
    pages = [(await seedPage(db, org)).pageId, (await seedPage(db, org)).pageId];
  });

  /** On the connection of a transaction that is open already. */
  const within = (other: TestDb) =>
    ({ transaction: (run: (tx: TestDb) => unknown) => run(other) }) as unknown as Database;

  const intoLibrary = () => async (on: Database) => {
    const item = { title, description: null, thumbnailUrl: null };
    await addLibraryItem(on, unnamed(org), { ...item, content: { ...PAGE, pageId: pages[0] } });
  };
  /** A save of a course, each with one lesson for each of these pages. */
  async function intoCourse(pageIds: readonly string[]) {
    const courseId = await seedCourse(db, org, { ...EMPTY, hasModules: true });
    const items = pageIds.map((pageId) => ({
      title,
      description: null,
      content: { ...PAGE, pageId },
    }));
    const modules = [{ title: 'One', items }];
    return async (on: Database) => {
      const saved = await saveCourseModules(on, unnamed(org), { courseId, revision: 0, modules });
      expect(saved.status).toBe('saved');
    };
  }
  /** The page of each lesson and each item of the library. */
  async function named(): Promise<(string | null)[]> {
    const { pageId } = courseItems;
    const inCourses = await db
      .select({ pageId })
      .from(courseItems)
      .where(eq(courseItems.organisationId, org));
    const inLibrary = await db
      .select({ pageId: libraryItems.pageId })
      .from(libraryItems)
      .where(eq(libraryItems.organisationId, org));
    return [...inCourses, ...inLibrary].map((one) => one.pageId);
  }

  type Save = () => Promise<(on: Database) => Promise<void>>;
  const inLibrary: Save = async () => intoLibrary();
  const inCourse: Save = () => intoCourse([pages[0]]);

  it.each<[string, Save, Save, number]>([
    ['two items of the library', inLibrary, inLibrary, 2],
    ['a lesson, after an item of the library', inLibrary, inCourse, 2],
    ['an item of the library, after a lesson', inCourse, inLibrary, 2],
    ['lessons of two courses', inCourse, inCourse, 2],
    [
      'lessons of two courses, in opposite order',
      () => intoCourse(pages),
      () => intoCourse([...pages].reverse()),
      4,
    ],
  ])('have a page each: %s', async (_what, first, second, count) => {
    const [one, other] = [await first(), await second()];
    await whileChanging(
      real,
      (held) => one(within(held)),
      () => other(db),
    );
    const all = await named();
    expect(all).toHaveLength(count);
    expect(new Set(all).size).toBe(count);
  });

  it('are held in one order, however they are named', async () => {
    const [low, high] = [...pages].sort();
    // Stored anew, the higher one first: that is how a look through the table comes to them.
    const rows = await db.delete(lessonPages).returning();
    for (const id of [high, low]) {
      await db.insert(lessonPages).values({ ...rows[0], id, organisationId: org });
    }
    await db.execute(sql`analyze lesson_pages`);
    const hold =
      (id: string): Change =>
      (other) =>
        other.select().from(lessonPages).where(eq(lessonPages.id, id)).for('no key update');
    const wanted = [high, low].map((pageId) => ({ pageId, itemId: null }));
    const held = () => db.transaction((tx) => ownPages(tx, wanted));
    expect(await whileChanging(real, hold(low), held, hold(high))).toEqual([high, low]);
  });
});
