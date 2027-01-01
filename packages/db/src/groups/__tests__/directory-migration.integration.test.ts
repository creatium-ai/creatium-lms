import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';

afterAll(removeMigrationFolders);

it('preserves old groups and accepts writes from a server that knows no directory paths', async () => {
  const t = await openTestDb(migrationsUpTo('0096_lesson_page_versions'));
  try {
    const org = await seedOrganisation(t.db);
    const oldInsert = (name: string) =>
      t.db.execute(sql`insert into groups (organisation_id, name) values (${org}, ${name})`);
    await oldInsert('Earlier');
    await migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });
    await oldInsert('Later');
    const paths = () => t.db.execute(sql`select directory_path from groups order by name`);
    expect((await paths()).rows).toEqual([{ directory_path: null }, { directory_path: null }]);
    await t.db.execute(sql`update groups set directory_path = '/Team' where name = 'Earlier'`);
    await t.db.execute(sql`update groups set name = 'First' where name = 'Earlier'`);
    await t.db.execute(sql`insert into users (organisation_id, email) values (${org}, 'a@b.test')`);
    expect((await paths()).rows).toEqual([{ directory_path: '/Team' }, { directory_path: null }]);
  } finally {
    await t.close();
  }
});
