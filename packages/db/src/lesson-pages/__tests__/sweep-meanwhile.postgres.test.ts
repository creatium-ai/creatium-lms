import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pageDoc, seedPicture } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { lessonPictures } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { addPage, sweepPages } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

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

    it('is refused for the page when the sweep comes first', async () => {
      const sweep = (other: TestDb) => sweepPages(partOf(other));
      expect(await whileChanging(pg, sweep, () => write(db))).toBe('no_such_picture');
      expect(await isThere()).toBe(false);
    });
  },
);
