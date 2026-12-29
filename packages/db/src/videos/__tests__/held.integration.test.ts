import { afterAll, beforeAll, expect, it } from 'vitest';
import { stored } from '../../__tests__/course-seeds.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { LINK_ITEM } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { contentHeld } from '../held.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

// An upload that was begun by the release before this one kept such a text, and is still to end.
it('says what a lesson holds as the release before files could be lessons did', async () => {
  const { pageId } = await seedPage(t.db, org);
  const fileId = await seedLessonFile(t.db, org);
  const contentUrl = 'https://example.test/a';
  const { courseId, items } = await seedInModules(t.db, org, [
    { ...LINK_ITEM, contentUrl },
    { ...PAGE_ITEM, pageId },
    { ...FILE_ITEM, fileId },
  ]);
  const course = await stored.course(t.db, courseId);
  const said = await t.db.transaction(async (tx) => {
    const all: (string | null)[] = [];
    for (const itemId of items) {
      all.push(await contentHeld(tx, course, { itemId }));
    }
    return all;
  });
  expect(said).toEqual([
    `link - - - - - - ${contentUrl} -`,
    `page - - - ${pageId}@1 - - - -`,
    `file - - - ${fileId} - - - -`,
  ]);
});
