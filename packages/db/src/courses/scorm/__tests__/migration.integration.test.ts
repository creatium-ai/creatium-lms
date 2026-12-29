import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb } from '../../../__tests__/test-db.js';

it('adds nullable package rules to a database at 0099', async () => {
  const t = await openTestDb(migrationsUpTo('0099_own_field_values'));
  const column = async () =>
    (
      await t.db.execute(
        sql`select data_type,is_nullable from information_schema.columns where table_schema='public' and table_name='scorm_packages' and column_name='lesson_order'`,
      )
    ).rows;
  try {
    expect(await column()).toEqual([]);
    await migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await column()).toEqual([{ data_type: 'json', is_nullable: 'YES' }]);
  } finally {
    await t.close();
    removeMigrationFolders();
  }
});
