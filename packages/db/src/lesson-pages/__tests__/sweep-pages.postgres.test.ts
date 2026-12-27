import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { lessonPages, organisations } from '../../schema.js';
import { holdPages } from '../hold.js';
import { sweepPages } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const { title, ...PAGE } = PAGE_ITEM;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(
  'old pages that no lesson names, during the sweep, on real Postgres',
  { timeout: 60_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let org: string;
    /** In the order in which a look through the table comes to them. */
    let pages: string[];

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'sweep_pages');
      db = pg.db as unknown as TestDb;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      await db.delete(organisations);
      org = await seedOrganisation(db);
      pages = [(await seedPage(db, org)).pageId, (await seedPage(db, org)).pageId];
      await db.update(lessonPages).set({ updatedAt: sql`now() - interval '31 days'` });
    });

    const isThere = async (id: string) =>
      (await db.$count(lessonPages, eq(lessonPages.id, id))) === 1;

    it('one stays when a course is being saved with it, and the others go', async () => {
      const courseId = await seedCourse(db, org, { ...EMPTY, hasModules: true });
      const items = [{ title, description: null, content: { ...PAGE, pageId: pages[0] } }];
      const saved = { courseId, revision: 0, modules: [{ title: 'One', items }] };
      const save = async (other: TestDb) =>
        expect(await saveCourseModules(partOf(other), unnamed(org), saved)).toMatchObject({
          status: 'saved',
        });

      expect(await whileChanging(pg, save, () => sweepPages(db))).toMatchObject({ pages: 1 });
      expect(await Promise.all(pages.map(isThere))).toEqual([true, false]);
    });

    it('does not wait for one that is held while it holds another', async () => {
      const hold = (id: string) => (other: TestDb) =>
        other.transaction((tx) => holdPages(tx, [id]));
      const sweep = () => sweepPages(db);

      expect(
        await whileChanging(
          pg,
          (o) => hold(pages[1])(partOf(o)),
          sweep,
          (o) => hold(pages[0])(partOf(o)),
        ),
      ).toMatchObject({ pages: 1 });
    });
  },
);
