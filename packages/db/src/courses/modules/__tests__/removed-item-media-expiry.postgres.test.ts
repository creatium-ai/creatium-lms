import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedInModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../../__tests__/file-seeds.js';
import { removalOf } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { type Database } from '../../../sign-in.js';
import { launchItem } from '../../items/launch.js';
import { rowsOf, timeText } from '../../raw.js';
import { listRemovedItems, restoreItem, saveCourseModules } from '../index.js';
import { cleanOldItems } from '../removed.js';

const { attempts, courseItems, courses } = schema;
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('restoring removed lesson media during native PostgreSQL cleanup', () => {
  let native: RealPostgres;
  let scratch: Database;
  beforeAll(async () => {
    native = await openRealPostgres(url ?? '', 'removed_media_expiry');
    scratch = native.db as unknown as Database;
  });
  afterAll(() => native?.close());

  async function removedFileLesson() {
    const seeds = native.db as unknown as TestDb;
    const org = await seedOrganisation(seeds);
    const actor = unnamed(org);
    const fileId = await seedLessonFile(scratch, org);
    const who = await seedInModules(seeds, org, [{ ...FILE_ITEM, fileId }, { title: 'Keep' }]);
    const [itemId, keep] = who.items;
    expect((await launchItem(scratch, { ...who, itemId })).status).toBe('launched');
    const out = await saveCourseModules(scratch, actor, {
      courseId: who.courseId,
      revision: 0,
      wasPublished: true,
      modules: [
        {
          id: who.module.id,
          title: 'Learn',
          items: [{ id: keep, title: 'Keep', description: '' }],
        },
      ],
    });
    expect(out.status).toBe('saved');
    const scope = { organisationId: org, courseId: who.courseId, limit: 5 };
    const attemptRows = () => scratch.select().from(attempts).where(eq(attempts.itemId, itemId));
    const itemRow = async () =>
      (await scratch.select().from(courseItems).where(eq(courseItems.id, itemId)))[0];
    return { actor, courseId: who.courseId, itemId, fileId, scope, attemptRows, itemRow };
  }

  const clean = (db: Database) =>
    cleanOldItems(
      db,
      (_item, error) => {
        throw error;
      },
      1,
    );
  const useZone = (db: Database, zone: string) =>
    db.execute(sql`select set_config('TimeZone', ${zone}, true)`);

  it('restores at equality with a skewed app clock while a later sweep skips the locked course', async () => {
    const { actor, courseId, itemId, fileId, scope, attemptRows, itemRow } =
      await removedFileLesson();
    const before = await attemptRows();
    expect(before).toHaveLength(1);
    await scratch.transaction(async (restoreTx) => {
      await useZone(restoreTx, 'America/New_York');
      const [{ removed }] = await rowsOf<{ removed: string }>(
        restoreTx,
        sql`select ${timeText(sql`(now() - interval '720 hours')`)} as removed`,
      );
      await scratch
        .update(courseItems)
        .set({ removedAt: sql`${removed}::timestamptz` })
        .where(eq(courseItems.id, itemId));
      // This transaction still sees the exact cutoff, before taking the course lock.
      expect(await clean(restoreTx)).toEqual({ deleted: 0, released: 0 });
      await restoreTx
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for('no key update');

      try {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(Date.parse(removed) + 32 * 24 * 3600 * 1000));
        const listed = await listRemovedItems(restoreTx, scope);
        expect(listed?.items).toMatchObject([
          {
            id: itemId,
            removal: removed,
            keptUntil: new Date(Date.parse(removed) + 720 * 3600 * 1000),
          },
        ]);
        await scratch.transaction(async (sweepTx) => {
          await useZone(sweepTx, 'Asia/Kolkata');
          await sweepTx.execute(sql`set local lock_timeout = '5s'`);
          const [candidate] = await sweepTx
            .select({
              expired: sql<boolean>`${courseItems.removedAt} < (now() - interval '720 hours')`,
            })
            .from(courseItems)
            .where(eq(courseItems.id, itemId));
          expect(candidate.expired).toBe(true);
          expect((await listRemovedItems(sweepTx, scope))?.items).toEqual([]);
          expect(await clean(sweepTx)).toEqual({ deleted: 0, released: 0 });
        });
        expect(
          await restoreItem(restoreTx, actor, {
            courseId,
            itemId,
            removal: removed,
            wasPublished: true,
          }),
        ).toMatchObject({ status: 'restored' });
      } finally {
        vi.useRealTimers();
      }
    });
    expect(await itemRow()).toMatchObject({ fileId, removedAt: null });
    expect(await attemptRows()).toEqual(before);
    expect(await clean(scratch)).toEqual({ deleted: 0, released: 0 });
  });

  it('refuses a waiting restore when an expired-media sweep owns the course', async () => {
    const { actor, courseId, itemId, scope, attemptRows, itemRow } = await removedFileLesson();
    const before = await attemptRows();
    expect(before).toHaveLength(1);
    await scratch
      .update(courseItems)
      .set({ removedAt: sql`now() - interval '721 hours'` })
      .where(eq(courseItems.id, itemId));
    const removal = await removalOf(scratch, itemId);
    let pending: ReturnType<typeof restoreItem> | undefined;
    try {
      await scratch.transaction(async (sweepTx) => {
        await useZone(sweepTx, 'America/New_York');
        expect(await clean(sweepTx)).toEqual({ deleted: 0, released: 1 });
        pending = scratch.transaction(async (restoreTx) => {
          await useZone(restoreTx, 'UTC');
          await restoreTx.execute(sql`set local lock_timeout = '10s'`);
          return restoreItem(restoreTx, actor, { courseId, itemId, removal, wasPublished: true });
        });
        void pending.catch(() => undefined);
        const waiting = sql`select pid from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'
          and query ilike '%for no key update%' and query ilike '%courses%'`;
        await expect
          .poll(async () => (await native.db.execute(waiting)).rowCount, { timeout: 6000 })
          .toBe(1);
      });
    } finally {
      await pending;
    }
    expect(await pending).toEqual({ status: 'item_not_found' });
    expect(await itemRow()).toMatchObject({
      fileId: null,
      moduleId: null,
      removedAt: expect.any(Date),
    });
    expect(await removalOf(scratch, itemId)).toBe(removal);
    expect(await attemptRows()).toEqual(before);
    expect((await listRemovedItems(scratch, scope))?.items).toEqual([]);
    expect(await clean(scratch)).toEqual({ deleted: 0, released: 0 });
  });
});
