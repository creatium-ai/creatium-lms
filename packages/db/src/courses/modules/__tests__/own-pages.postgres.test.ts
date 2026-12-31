import { expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../../__tests__/page-seeds.js';
import { openRealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { saveCourseModules } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const { title, ...content } = PAGE_ITEM;

it.skipIf(!url)('holds the page a lesson gives up until its replacement commits', async () => {
  const real = await openRealPostgres(url ?? '', 'replace_page');
  try {
    const db = real.db as unknown as TestDb;
    const org = await seedOrganisation(db);
    const { pageId: previous } = await seedPage(db, org);
    const { pageId } = await seedPage(db, org);
    const courseId = await seedCourse(db, org, { ...EMPTY, hasModules: true });
    const module = await seedModule(db, { organisationId: org, courseId });
    const id = await seedItem(db, module, 0, { ...PAGE_ITEM, pageId: previous });
    const items = [{ id, title, description: null, content: { ...content, pageId } }];
    const modules = [{ id: module.id, title: 'Module 1', items }];
    const lock = () =>
      real.pool.query('select id from lesson_pages where id = $1 for no key update nowait', [
        previous,
      ]);
    await real.db.transaction(async (tx) => {
      const result = await saveCourseModules(tx, unnamed(org), { courseId, revision: 0, modules });
      expect(result.status).toBe('saved');
      await expect(lock()).rejects.toMatchObject({ code: '55P03' });
    });
    expect((await lock()).rows).toEqual([{ id: previous }]);
  } finally {
    await real.close();
  }
});
