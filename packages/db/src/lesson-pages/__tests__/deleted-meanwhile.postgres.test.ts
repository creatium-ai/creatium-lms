import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, sampleBook, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { setPublished } from '../../courses/authoring.js';
import { saveCoursePicture } from '../../courses/cover.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { restoreCourse } from '../../courses/restore.js';
import { type Database } from '../../sign-in.js';
import { findPage, pageVersions, savePage } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const DRAFT = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const NEW = { doc: pageDoc('New'), pictureIds: [] };

describe.skipIf(!url)(
  'saving a page while someone deletes its course, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let org: string;
    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'page_deleted_meanwhile');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());
    afterEach(() => void vi.unstubAllEnvs());
    beforeEach(async () => {
      org = await seedOrganisation(db);
    });

    async function courseWithPage() {
      const { pageId } = await seedPage(db, org, 'Old');
      const courseId = await seedCourse(db, org, DRAFT);
      const module = await seedModule(db, { organisationId: org, courseId });
      await seedItem(db, module, 0, { ...PAGE_ITEM, pageId });
      return { courseId, pageId };
    }
    const save = async (pageId: string, on = db) =>
      (await savePage(on, org, { id: pageId, revision: 1 }, NEW)).status;
    const revisionOf = async (pageId: string) => (await findPage(db, org, pageId))?.revision;

    async function untilOneWaits(): Promise<void> {
      const waiting = sql`select 1 from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`;
      await expect.poll(async () => (await pg.db.execute(waiting)).rowCount).toBe(1);
    }
    /** Does `first`, and commits it only once `second` waits for it. */
    async function inTurn<T>(first: (on: Database) => Promise<unknown>, second: () => Promise<T>) {
      let late: Promise<T> | undefined;
      await db.transaction(async (tx) => {
        await first(tx as unknown as Database);
        late = second();
        await untilOneWaits();
      });
      return late;
    }

    it('refuses an old editor saving while a page becomes a book', async () => {
      const { pageId } = await courseWithPage();
      const book = { doc: sampleBook(), pictureIds: [] };
      const convert = (on: Database) => savePage(on, org, { id: pageId, revision: 1 }, book);
      expect(await inTurn(convert, () => save(pageId))).toBe('changed');
      expect(await findPage(db, org, pageId)).toMatchObject({ doc: book.doc, revision: 2 });
    });

    it('keeps the previous words once when two saves start from the same revision', async () => {
      const { pageId } = await courseWithPage();
      const second = await inTurn(
        (on) => save(pageId, on),
        () => save(pageId),
      );
      expect(second).toBe('changed');
      expect(await pageVersions(db, org, pageId)).toHaveLength(1);
    });

    it('writes nothing into a course that is being deleted', async () => {
      const { courseId, pageId } = await courseWithPage();
      const remove = (on: Database) => deleteCourse(on, unnamed(org), courseId);
      expect(await inTurn(remove, () => save(pageId))).toBe('not_found');
      await restoreCourse(db, unnamed(org), courseId);
      expect(await revisionOf(pageId)).toBe(1);
    });

    it('lets a delete wait for a save that began before it', async () => {
      const { courseId, pageId } = await courseWithPage();
      const write = (on: Database) => save(pageId, on);
      const remove = () => deleteCourse(db, unnamed(org), courseId);
      expect(await inTurn(write, remove)).toBe('deleted');
      await restoreCourse(db, unnamed(org), courseId);
      expect(await revisionOf(pageId)).toBe(2);
    });

    it('finds no page of a course that is being deleted for good', async () => {
      const { courseId, pageId } = await courseWithPage();
      await deleteCourse(db, unnamed(org), courseId);
      const deletion = await stored.deletion(db, courseId);
      const remove = (on: Database) => deleteCourseForGood(on, unnamed(org), courseId, deletion);
      expect(await inTurn(remove, () => save(pageId))).toBe('not_found');
      expect(await revisionOf(pageId)).toBeUndefined();
    });

    it('waits for a course that is being restored, so that nobody publishes it meanwhile', async () => {
      const { courseId, pageId } = await courseWithPage();
      await deleteCourse(db, unnamed(org), courseId);
      const restore = (on: Database) => restoreCourse(on, unnamed(org), courseId);
      expect(await inTurn(restore, () => save(pageId))).toBe('saved');
      expect(await revisionOf(pageId)).toBe(2);
    });

    it('writes nothing into a course that is being published', async () => {
      const { courseId, pageId } = await courseWithPage();
      const publish = (on: Database) => setPublished(on, unnamed(org), courseId, true);
      expect(await inTurn(publish, () => save(pageId))).toBe('live');
      expect(await revisionOf(pageId)).toBe(1);
    });

    it('never waits forever beside a delete and a new picture of the course', async () => {
      // With a limit, whoever stores a picture holds the company alone.
      vi.stubEnv('COMPANY_MAX_STORAGE_MB', '100');
      const all = await Promise.all(Array.from({ length: ROUNDS }, courseWithPage));
      const picture = { contentType: 'image/png', bytes: Buffer.from('x') } as const;
      const done = await Promise.all(
        all.map(({ courseId, pageId }) =>
          Promise.all([
            save(pageId),
            saveCoursePicture(db, unnamed(org), courseId, picture),
            deleteCourse(db, unnamed(org), courseId),
          ]),
        ),
      );
      for (const [i, [status]] of done.entries()) {
        const { courseId, pageId } = all[i];
        await restoreCourse(db, unnamed(org), courseId);
        expect([status, await revisionOf(pageId)]).toEqual(
          status === 'saved' ? ['saved', 2] : ['not_found', 1],
        );
      }
    });
  },
);
