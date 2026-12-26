import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { pageRevisions, savePage } from '../index.js';

let test: OpenTestDb;
beforeAll(async () => {
  test = await openTestDb();
});
afterAll(() => test.close());

it('gives the revision of each page asked for, and none of another organisation', async () => {
  const org = await seedOrganisation(test.db);
  const other = await seedOrganisation(test.db);
  const [first, second, theirs] = [
    (await seedPage(test.db, org)).pageId,
    (await seedPage(test.db, org)).pageId,
    (await seedPage(test.db, other)).pageId,
  ];
  const empty = { doc: { type: 'doc' as const, content: [] }, pictureIds: [] };
  await savePage(test.db, org, { id: second, revision: 1 }, empty);
  const found = await pageRevisions(test.db, org, [first, second, theirs, first]);
  expect(found).toEqual(
    new Map([
      [first, 1],
      [second, 2],
    ]),
  );
  expect(await pageRevisions(test.db, org, [])).toEqual(new Map());
});
