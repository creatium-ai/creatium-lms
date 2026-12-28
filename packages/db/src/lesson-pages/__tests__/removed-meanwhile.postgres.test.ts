import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { removalOf, seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { setPublished } from '../../courses/authoring.js';
import { findCourseModules, restoreItem, saveCourseModules } from '../../courses/modules/index.js';
import { courseItems } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { findPage, savePage } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const APPROVED = 'Approved copy';
const STALE = { doc: pageDoc('Stale draft'), pictureIds: [] };

describe.skipIf(!url)(
  'an old save of a page while its lesson is taken out of a published course, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let org: string;
    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'page_removed_meanwhile');
      db = pg.db as unknown as Database;
      org = await seedOrganisation(db);
    });
    afterAll(() => pg.close());

    /** A published course of two lessons, the second with the page. */
    async function published() {
      const { pageId } = await seedPage(db, org, APPROVED);
      const courseId = await seedCourse(db, org, EMPTY);
      const module = await seedModule(db, { organisationId: org, courseId });
      const first = await seedItem(db, module, 0);
      const itemId = await seedItem(db, module, 1, { ...PAGE_ITEM, pageId });
      expect((await setPublished(db, unnamed(org), courseId, true)).status).toBe('updated');
      const { revision } = (await findCourseModules(db, org, courseId)) ?? { revision: 0 };
      const kept = { id: first, title: 'First', description: null };
      const modules = [{ id: module.id, title: 'One', items: [kept] }];
      return { courseId, itemId, pageId, without: { courseId, revision, modules } };
    }
    type Published = Awaited<ReturnType<typeof published>>;

    const save = async ({ pageId }: Published, on = db) =>
      (await savePage(on, org, { id: pageId, revision: 1 }, STALE)).status;
    const remove = async ({ without }: Published, on = db) =>
      (await saveCourseModules(on, unnamed(org), without)).status;

    async function untilOneWaits(): Promise<void> {
      const waiting = sql`select 1 from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`;
      await expect.poll(async () => (await pg.db.execute(waiting)).rowCount).toBe(1);
    }
    /** What both answer, where the first is final only once the second waits for it. */
    async function inTurn(first: (on: Database) => Promise<string>, second: () => Promise<string>) {
      let late: Promise<string> | undefined;
      const early = await db.transaction(async (tx) => {
        const done = await first(tx as unknown as Database);
        late = second();
        await untilOneWaits();
        return done;
      });
      return [early, await late];
    }
    /** The text learners read once the lesson is back. */
    async function backWithText({ courseId, itemId, pageId }: Published): Promise<string> {
      const [out] = await db.select().from(courseItems).where(eq(courseItems.id, itemId));
      expect(out.removedAt).toBeInstanceOf(Date);
      const back = await restoreItem(db, unnamed(org), {
        courseId,
        itemId,
        removal: await removalOf(db, itemId),
        wasPublished: true,
      });
      expect(back.status).toBe('restored');
      return JSON.stringify((await findPage(db, org, pageId))?.doc);
    }

    it('writes nothing when it waits for the removal', async () => {
      const course = await published();
      const answers = await inTurn(
        (on) => remove(course, on),
        () => save(course),
      );
      const text = await backWithText(course);
      expect(text).toContain(APPROVED);
      expect(text).not.toContain('Stale draft');
      expect(answers).toEqual(['saved', 'live']);
    });

    it('writes nothing when the removal waits for it', async () => {
      const course = await published();
      const answers = await inTurn(
        (on) => save(course, on),
        () => remove(course),
      );
      expect(await backWithText(course)).toContain(APPROVED);
      expect(answers).toEqual(['live', 'saved']);
    });
  },
);
