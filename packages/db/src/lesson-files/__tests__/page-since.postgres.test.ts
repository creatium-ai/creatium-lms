import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { whileChanging, within } from '../../__tests__/while-changing.js';
import { NO_CONTENT } from '../../courses/content-values.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { savePage } from '../../lesson-pages/change.js';
import { findLibraryItem, updateLibraryItem } from '../../library/index.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { lessonFileFor } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const LINK = { kind: 'link', contentUrl: 'https://example.test/', completionRule: 'on_open' };

describe.skipIf(!url)('a lesson file and another change', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'page_since');
    db = real.db as unknown as TestDb;
  });
  beforeEach(async () => {
    org = await seedOrganisation(db);
  });
  afterAll(() => real.close());

  const writeOn = async (pageId: string, on: Database = db) => {
    const page = { doc: pageDoc('What a colleague wrote since'), pictureIds: [] };
    const saved = await savePage(on, org, { id: pageId, revision: 1 }, page);
    expect(saved.status).toBe('saved');
  };
  const replace = (id: string, fileId: string) =>
    updateLibraryItem(db, unnamed(org), id, {
      content: { kind: 'file', contentUrl: null, completionRule: 'on_confirm', fileId },
    });

  async function untilWaiting(wanted: number): Promise<void> {
    for (let tries = 0; tries < 250; tries += 1) {
      const { rows } = await real.pool.query(`select 1 from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`);
      if (rows.length >= wanted) {
        return;
      }
      await sleep(20);
    }
    throw new Error(`there are not ${wanted} that wait`);
  }

  it('waits for a page of the library that is being saved, and then leaves it', async () => {
    const { pageId } = await seedPage(db, org);
    const id = await seedLibraryItem(db, org, { ...PAGE_ITEM, pageId });
    const fileId = await seedLessonFile(db, org);
    const answer = await whileChanging(
      real,
      (other) => writeOn(pageId, within(other)),
      () => replace(id, fileId),
    );
    expect(answer).toBe('changed_elsewhere');
    expect(await findLibraryItem(db, org, id)).toMatchObject({ kind: 'page', pageId });
  });

  it('leaves a page whose save began before the upload and ended after it', async () => {
    const { pageId } = await seedPage(db, org);
    const id = await seedLibraryItem(db, org, { ...PAGE_ITEM, pageId });
    const saving = await real.pool.connect();
    try {
      await saving.query('begin');
      // The transaction has its time from here on, as when the save waits for its course.
      await saving.query('select now()');
      const fileId = await seedLessonFile(db, org);
      await writeOn(pageId, within(drizzle(saving, { schema }) as unknown as TestDb));
      await saving.query('commit');
      expect(await replace(id, fileId)).toBe('changed_elsewhere');
    } finally {
      saving.release();
    }
    expect(await findLibraryItem(db, org, id)).toMatchObject({ kind: 'page', pageId });
  });

  it('does not wait in a circle with a course that is deleted for good', async () => {
    const { pageId } = await seedPage(db, org);
    const fileId = await seedLessonFile(db, org);
    const courseId = await seedCourse(db, org, {
      ...{ ...NO_CONTENT, hasModules: true, published: false },
    });
    const module = await seedModule(db, { organisationId: org, courseId });
    await seedItem(db, module, 0, { ...PAGE_ITEM, pageId });
    await seedItem(db, module, 1, { ...FILE_ITEM, fileId });
    // The library has both as well, so they are found while the course is deleted.
    const id = await seedLibraryItem(db, org, { ...PAGE_ITEM, pageId });
    await seedLibraryItem(db, org, { ...FILE_ITEM, fileId });
    await writeOn(pageId);
    await deleteCourse(db, unnamed(org), courseId);
    const deletion = (await stored.deletion(db, courseId)) as string;

    const holder = await real.pool.connect();
    await holder.query('begin');
    await holder.query('select id from lesson_files where id = $1 for update', [fileId]);
    const replacing = replace(id, fileId);
    await untilWaiting(1);
    const deleting = deleteCourseForGood(db, unnamed(org), courseId, deletion);
    await untilWaiting(2);
    await holder.query('commit');
    holder.release();
    expect(await Promise.all([replacing, deleting])).toEqual(['changed_elsewhere', 'deleted']);
  });

  it('is not given for a lesson that is being taken out', async () => {
    const fileId = await seedLessonFile(db, org);
    const seeded = await seedInModules(db, org, [{}, { ...FILE_ITEM, fileId }]);
    const { courseId, userId, items, module } = seeded;
    const ask = { organisationId: org, userId, courseId, itemId: items[1] };
    expect(await lessonFileFor(db, ask)).toMatchObject({ id: fileId });
    const given = await whileChanging(
      real,
      async (other) => {
        const kept = { id: items[0], title: 'Kept', description: null, content: LINK as never };
        const modules = [{ id: module.id, title: 'One', items: [kept] }];
        const change = { courseId, revision: 0, modules };
        expect(await saveCourseModules(within(other), unnamed(org), change)).toMatchObject({
          status: 'saved',
        });
      },
      () => lessonFileFor(db, ask),
    );
    expect(given).toBeUndefined();
  });
});
