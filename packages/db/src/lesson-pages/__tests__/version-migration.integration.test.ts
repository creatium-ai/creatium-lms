import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { seedPage } from '../../__tests__/page-seeds.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { lessonPageVersions } from '../../schema.js';
import { pageVersions } from '../index.js';

afterAll(removeMigrationFolders);

it('leaves existing pages untouched and starts without history', async () => {
  const t = await openTestDb(migrationsUpTo('0092_own_fields'));
  try {
    const org = await seedOrganisation(t.db);
    const { pageId } = await seedPage(t.db, org);
    const page = () => t.db.execute(sql`select xmin, row_to_json(p)::text from lesson_pages p`);
    const before = await page();
    await migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect((await page()).rows).toEqual(before.rows);
    expect(await t.db.$count(lessonPageVersions)).toBe(0);
    expect(await pageVersions(t.db, org, pageId)).toEqual([]);
  } finally {
    await t.close();
  }
});
