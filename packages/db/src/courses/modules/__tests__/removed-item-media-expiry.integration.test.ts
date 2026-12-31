import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedInModules } from '../../../__tests__/course-item-seeds.js';
import { LINK_CONTENT, unnamed } from '../../../__tests__/course-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../../__tests__/file-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { fileItem, READY, seedVideo } from '../../../__tests__/video-seeds.js';
import { claimLessonFileGarbage } from '../../../lesson-files/sweep.js';
import { attempts, courseItems } from '../../../schema.js';
import type { Database } from '../../../sign-in.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { claimVideoGarbage } from '../../../videos/sweep.js';
import { launchItem } from '../../items/launch.js';
import { lessonHistory } from '../../lesson-history.js';
import { cleanOldItems } from '../removed.js';
import { saveCourseModules } from '../save.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t?.close());

it.each(['file', 'video'] as const)(
  'releases only expired %s references from started lessons',
  async (kind) => {
    const org = await seedOrganisation(t.db);
    const actor = unnamed(org);
    const source = async () =>
      kind === 'file' ? seedLessonFile(t.db, org) : (await seedVideo(t.db, org, null, READY)).id;
    const media = (id: string) => (kind === 'file' ? { ...FILE_ITEM, fileId: id } : fileItem(id));
    const [only, shared] = await Promise.all([source(), source()]);
    const from = await seedInModules(t.db, org, [media(only), media(shared), { title: 'Other' }]);
    const sibling = await seedInModules(t.db, org, [media(shared)]);
    const [onlyId, sharedId, otherId] = from.items;
    const who = { scope: wholeOrganisation(org), courseId: from.courseId, userId: from.userId };
    for (const itemId of [onlyId, sharedId]) {
      expect(await launchItem(t.db, { ...from, itemId })).toMatchObject({ status: 'launched' });
    }
    const lookup = async (id: string) =>
      (await t.db.select().from(courseItems).where(eq(courseItems.id, id)))[0];
    const historyRows = () =>
      t.db.select().from(attempts).where(eq(attempts.enrolmentId, from.id)).orderBy(attempts.id);
    const attemptRows = await historyRows();
    expect(attemptRows.filter(({ itemId }) => itemId !== null)).toHaveLength(2);
    expect(
      await saveCourseModules(t.db, actor, {
        courseId: from.courseId,
        revision: 0,
        wasPublished: true,
        modules: [
          {
            id: from.module.id,
            title: 'Part',
            items: [{ title: 'Kept', description: null, content: LINK_CONTENT }],
          },
        ],
      }),
    ).toMatchObject({ status: 'saved' });
    const readHistory = () => lessonHistory(t.db, who);
    const history = await readHistory();
    expect(history?.map(({ title }) => title)).toEqual(['Kept']);
    const stamp = async (id: string, hours: number) =>
      t.db
        .update(courseItems)
        .set({ removedAt: sql`now() - make_interval(hours => ${hours})` })
        .where(eq(courseItems.id, id));
    const ref = async (id: string) => (await lookup(id))[kind === 'file' ? 'fileId' : 'videoId'];
    const cleanup = (connection: Database = t.db) =>
      cleanOldItems(
        connection,
        (_item, error) => {
          throw error;
        },
        1,
      );
    await t.db.transaction(async (tx) => {
      await tx
        .update(courseItems)
        .set({ removedAt: sql`now() - interval '720 hours'` })
        .where(eq(courseItems.id, onlyId));
      expect(await cleanup(tx)).toEqual({ deleted: 0, released: 0 });
    });
    expect(await ref(onlyId)).toBe(only);
    await stamp(onlyId, 723);
    await stamp(sharedId, 722);
    await stamp(otherId, 721);
    expect(await cleanup()).toEqual({ deleted: 0, released: 1 });
    expect(await ref(onlyId)).toBeNull();
    expect(await ref(sharedId)).toBe(shared);
    expect(await lookup(otherId)).toBeDefined();
    expect(await cleanup()).toEqual({ deleted: 0, released: 1 });
    expect(await ref(sharedId)).toBeNull();
    expect(await lookup(otherId)).toBeDefined();
    expect(await cleanup()).toEqual({ deleted: 1, released: 0 });
    expect(await lookup(otherId)).toBeUndefined();
    expect(await cleanup()).toEqual({ deleted: 0, released: 0 });
    expect(await readHistory()).toEqual(history);
    expect(await historyRows()).toEqual(attemptRows);
    expect(await launchItem(t.db, { ...sibling, itemId: sibling.items[0] })).toMatchObject({
      status: 'launched',
    });
    const garbage =
      kind === 'file' ? await claimLessonFileGarbage(t.db) : await claimVideoGarbage(t.db);
    expect(garbage.some(({ id }) => id === shared)).toBe(false);
    expect(garbage.some(({ id }) => id === only)).toBe(kind === 'video');
  },
);
