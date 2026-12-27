import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPicture } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { copyCourse } from '../../courses/copy/index.js';
import { lessonPages, lessonPictures } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { addPage, savePage, sweepPages } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const DRAFT = { published: false, kind: null, contentUrl: null, completionRule: null } as const;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(
  'an old picture that is put into a page during the sweep, on real Postgres',
  { timeout: 60_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let org: string;
    let pictureId: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'sweep_meanwhile');
      db = pg.db as unknown as TestDb;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      org = await seedOrganisation(db);
      pictureId = await seedPicture(db, org);
      const createdAt = sql`now() - interval '31 days'`;
      await db.update(lessonPictures).set({ createdAt }).where(eq(lessonPictures.id, pictureId));
    });

    const write = async (on: Database) =>
      (await addPage(on, org, { doc: pageDoc('New', [pictureId]), pictureIds: [pictureId] }))
        .status;
    const isThere = async () =>
      (await db.$count(lessonPictures, eq(lessonPictures.id, pictureId))) === 1;

    it('stays when the page is written first', async () => {
      await whileChanging(
        pg,
        (other) => write(partOf(other)),
        () => sweepPages(db),
      );
      expect(await isThere()).toBe(true);
    });

    /** A course with a lesson that shows the picture. */
    async function courseWithIt() {
      const courseId = await seedCourse(db, org, DRAFT);
      const module = await seedModule(db, { organisationId: org, courseId });
      const pictureIds = [pictureId];
      const [{ id }] = await db
        .insert(lessonPages)
        .values({ organisationId: org, doc: pageDoc('Now', pictureIds), pictureIds })
        .returning();
      await seedItem(db, module, 0, { ...PAGE_ITEM, pageId: id });
      const save = async (on: Database, revision: number, pictures: string[]) => {
        const page = { doc: pageDoc('Now', pictures), pictureIds: pictures };
        expect(await savePage(on, org, { id, revision }, page)).toMatchObject({ status: 'saved' });
      };
      return { courseId, save };
    }

    it('stays when it is put back into a page', async () => {
      const { save } = await courseWithIt();
      await save(db, 1, []);
      const putBack = (other: TestDb) => save(partOf(other), 2, [pictureId]);
      await whileChanging(pg, putBack, () => sweepPages(db));
      expect(await isThere()).toBe(true);
    });

    it('stays when only the copy of a course still shows it', async () => {
      const { courseId, save } = await courseWithIt();
      const copyAlone = async (other: TestDb) => {
        await copyCourse(partOf(other), unnamed(org), courseId);
        await save(db, 1, []);
      };
      await whileChanging(pg, copyAlone, () => sweepPages(db));
      expect(await isThere()).toBe(true);
    });

    it('is refused for the page when the sweep comes first', async () => {
      const sweep = (other: TestDb) => sweepPages(partOf(other));
      expect(await whileChanging(pg, sweep, () => write(db))).toBe('no_such_picture');
      expect(await isThere()).toBe(false);
    });
  },
);
