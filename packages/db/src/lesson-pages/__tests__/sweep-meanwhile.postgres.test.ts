import { eq, sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPicture } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, untilOneWaits, whileChanging } from '../../__tests__/while-changing.js';
import { copyCourse } from '../../courses/copy/index.js';
import { lessonPages, lessonPageVersions, lessonPictures, organisations } from '../../schema.js';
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

    it('waits for a company that is closing, and then leaves its old versions there', async () => {
      await db.insert(lessonPages).values({ organisationId: org, doc: pageDoc('Now') });
      const [page] = await db.select().from(lessonPages).where(eq(lessonPages.organisationId, org));
      const keptAt = sql`now() - interval '91 days'`;
      await db
        .insert(lessonPageVersions)
        .values({ organisationId: org, pageId: page.id, doc: pageDoc('Old'), keptAt });
      await whileChanging(
        pg,
        (other) =>
          partOf(other)
            .update(organisations)
            .set({ closedAt: sql`now()` })
            .where(eq(organisations.id, org)),
        () => sweepPages(db),
      );
      expect(await db.$count(lessonPageVersions, eq(lessonPageVersions.pageId, page.id))).toBe(1);
    });

    /** A course with a lesson that shows these pictures. */
    async function courseWith(pictureIds: string[]) {
      const courseId = await seedCourse(db, org, DRAFT);
      const module = await seedModule(db, { organisationId: org, courseId });
      const [{ id }] = await db
        .insert(lessonPages)
        .values({ organisationId: org, doc: pageDoc('Now', pictureIds), pictureIds })
        .returning();
      await seedItem(db, module, 0, { ...PAGE_ITEM, pageId: id });
      const save = async (on: Database, revision: number, pictures: string[]) => {
        const page = { doc: pageDoc('Now', pictures), pictureIds: pictures };
        expect(await savePage(on, org, { id, revision }, page)).toMatchObject({ status: 'saved' });
        // An earlier version would keep the picture too. Only the pages count here.
        await on.delete(lessonPageVersions).where(eq(lessonPageVersions.pageId, id));
      };
      return { courseId, id, save };
    }

    it('stays when it is put back into a page', async () => {
      const { save } = await courseWith([pictureId]);
      await save(db, 1, []);
      const putBack = (other: TestDb) => save(partOf(other), 2, [pictureId]);
      await whileChanging(pg, putBack, () => sweepPages(db));
      expect(await isThere()).toBe(true);
    });

    /** Until this has ended, or waits for a lock that someone else holds. */
    const endsOrWaits = (doing: Promise<unknown>) => Promise.race([doing, untilOneWaits(pg)]);

    it('stays when only the copy of a course still shows it', async () => {
      const { courseId, save } = await courseWith([pictureId]);
      let taken: Promise<void> | undefined;
      const copy = async (other: TestDb) => {
        await copyCourse(partOf(other), unnamed(org), courseId);
        taken = save(db, 1, []);
        await endsOrWaits(taken);
      };
      await whileChanging(pg, copy, () => sweepPages(db));
      await taken;
      await sweepPages(db);
      expect(await isThere()).toBe(true);
    });

    /** The same transaction, where something else happens once the pictures of a page are held. */
    function afterHoldingPictures(other: TestDb, happens: () => Promise<unknown>): TestDb {
      const execute = async (asked: SQL) => {
        const answer = await other.execute(asked);
        if (/lesson_pictures[^]*for key share/.test(new PgDialect().sqlToQuery(asked).sql)) {
          await happens();
        }
        return answer;
      };
      return Object.assign(Object.create(other) as TestDb, { execute });
    }
    /** How many pictures are named by a page and are gone. */
    async function missing(): Promise<number> {
      const { rows } = await db.execute<{ count: number }>(sql`select count(*)::int as "count"
        from lesson_pages p, unnest(p.picture_ids) shown
        where not exists (select 1 from lesson_pictures f where f.id = shown)`);
      return rows[0].count;
    }

    it('is not missing in a copy when the first page gets and loses it meanwhile', async () => {
      const { courseId, id } = await courseWith([]);
      const change = async (revision: number, pictureIds: string[]) =>
        savePage(db, org, { id, revision }, { doc: pageDoc('Now', pictureIds), pictureIds });
      const later: Promise<unknown>[] = [];
      const orWaits = (doing: Promise<unknown>) => {
        later.push(doing);
        return endsOrWaits(doing);
      };
      const copy = async (other: TestDb) => {
        const during = afterHoldingPictures(other, () => orWaits(change(1, [pictureId])));
        await copyCourse(partOf(during), unnamed(org), courseId);
        await orWaits(later[0].then(() => change(2, [])));
      };
      await whileChanging(pg, copy, () => sweepPages(db));
      await Promise.all(later);
      expect(await missing()).toBe(0);
    });

    it('is refused for the page when the sweep comes first', async () => {
      const sweep = (other: TestDb) => sweepPages(partOf(other));
      expect(await whileChanging(pg, sweep, () => write(db))).toBe('no_such_picture');
      expect(await isThere()).toBe(false);
    });
  },
);
