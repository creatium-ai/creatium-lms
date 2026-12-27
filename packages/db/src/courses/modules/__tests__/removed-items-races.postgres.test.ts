import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { removalOf, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../../__tests__/test-db.js';
import { setCompanyClosed } from '../../../companies/changes.js';
import * as schema from '../../../schema.js';
import { type Database } from '../../../sign-in.js';
import { deleteCourse } from '../../delete.js';
import { restoreCourse } from '../../restore.js';
import {
  deleteOldItems,
  findCourseModules,
  listRemovedItems,
  restoreItem,
  saveCourseModules,
} from '../index.js';

const { courseItems, organisations } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false } as const;

describe.skipIf(!url)(
  'a lesson that was taken out, while others work on it, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let org: string;
    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'removed_items_races');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      org = await seedOrganisation(db);
    });

    const read = async (courseId: string) => {
      const course = await findCourseModules(db, org, courseId);
      if (!course) {
        throw new Error('no such course');
      }
      return course;
    };
    const save = async (courseId: string, revision: number, modules: { title: string }[]) => {
      const sent = modules.map((module) => ({ items: [], ...module }));
      return (await saveCourseModules(db, unnamed(org), { courseId, revision, modules: sent }))
        .status;
    };
    /** A course whose only lesson was taken out, with its module. */
    async function takenOut() {
      const courseId = await seedCourse(db, org, EMPTY);
      const module = await seedModule(db, { organisationId: org, courseId });
      const itemId = await seedItem(db, module, 0, { title: 'A' });
      expect(await save(courseId, (await read(courseId)).revision, [])).toBe('saved');
      return { courseId, itemId };
    }
    const many = () => Promise.all(Array.from({ length: ROUNDS }, takenOut));
    const removalIn = (itemId: string) => removalOf(db, itemId);
    const restore = async (place: { courseId: string; itemId: string }) => {
      const removal = await removalIn(place.itemId);
      return (await restoreItem(db, unnamed(org), { ...place, removal })).status;
    };
    const lessonsOf = async (courseId: string) =>
      (await read(courseId)).modules.flatMap(({ items }) => items.map(({ id }) => id));

    it('comes back once when two people ask for it', async () => {
      const all = await many();
      const answers = await Promise.all(
        all.map((place) => Promise.all([restore(place), restore(place)])),
      );
      for (const [i, both] of answers.entries()) {
        expect(both.toSorted()).toEqual(['item_not_found', 'restored']);
        expect(await lessonsOf(all[i].courseId)).toEqual([all[i].itemId]);
      }
    });

    it('is in the course beside what is saved at the same moment, or the save is refused', async () => {
      const all = await many();
      await Promise.all(
        all.map(async ({ courseId, itemId }) => {
          const { revision } = await read(courseId);
          const [saved, restored] = await Promise.all([
            save(courseId, revision, [{ title: 'New' }]),
            restore({ courseId, itemId }),
          ]);
          expect(restored).toBe('restored');
          expect(await lessonsOf(courseId)).toEqual([itemId]);
          const titles = (await read(courseId)).modules.map(({ title }) => title);
          expect(titles.includes('New')).toBe(saved === 'saved');
          expect(['saved', 'modules_changed']).toContain(saved);
        }),
      );
    });

    it('stays out when it is taken out again while someone restores it from an old list', async () => {
      const { courseId, itemId } = await takenOut();
      const place = { courseId, itemId, removal: await removalIn(itemId) };
      let late: Promise<string> | undefined;
      await db.transaction(async (tx) => {
        expect((await restoreItem(tx, unnamed(org), place)).status).toBe('restored');
        const { revision } = (await findCourseModules(tx, org, courseId))!;
        const without = { courseId, revision, modules: [] };
        expect((await saveCourseModules(tx, unnamed(org), without)).status).toBe('saved');
        late = restoreItem(db, unnamed(org), place).then(({ status }) => status);
        const waiting = sql`select 1 from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`;
        await expect.poll(async () => (await pg.db.execute(waiting)).rowCount).toBe(1);
      });
      expect(await late).toBe('removed_again');
      expect(await lessonsOf(courseId)).toEqual([]);
      expect(await restore({ courseId, itemId })).toBe('restored');
    });

    it('comes back before its course is deleted, or stays taken out', async () => {
      const all = await many();
      const answers = await Promise.all(
        all.map(({ courseId, itemId }) =>
          Promise.all([restore({ courseId, itemId }), deleteCourse(db, unnamed(org), courseId)]),
        ),
      );
      for (const [i, [restored, deleted]] of answers.entries()) {
        const { courseId, itemId } = all[i];
        expect(deleted).toBe('deleted');
        await restoreCourse(db, unnamed(org), courseId);
        const isBack = (await lessonsOf(courseId)).includes(itemId);
        const waits = await listRemovedItems(db, { organisationId: org, courseId, limit: 1 });
        expect([restored, waits?.items.length]).toEqual(
          isBack ? ['restored', 0] : ['not_found', 1],
        );
      }
    });

    it('stays when its company closes while the clean-up is on its way', async () => {
      const { itemId } = await takenOut();
      const longAgo = sql`now() - interval '40 days'`;
      await db.update(courseItems).set({ removedAt: longAgo }).where(eq(courseItems.id, itemId));
      const slug = crypto.randomUUID();
      await db.update(organisations).set({ slug }).where(eq(organisations.id, org));
      const failed: unknown[] = [];
      const cleanUp = () => deleteOldItems(db, (_one, error) => failed.push(error));

      const waiting = sql`select 1 from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`;
      let cleaning: Promise<number> | undefined;
      await db.transaction(async (tx) => {
        const closed = { closedAt: new Date() };
        await tx.update(organisations).set(closed).where(eq(organisations.id, org));
        cleaning = cleanUp();
        await expect.poll(async () => (await pg.db.execute(waiting)).rowCount).toBe(1);
      });
      expect([await cleaning, failed]).toEqual([0, []]);
      expect(await db.$count(courseItems, eq(courseItems.id, itemId))).toBe(1);
      await setCompanyClosed(db, slug, false);
      expect(await cleanUp()).toBe(1);
    });
  },
);
