import { getTableName } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { LEFT_TABLES } from '../../move/left-tables.js';
import { GIVEN_TABLES } from '../../person-data/tables.js';
import { backgroundJobs } from '../../schema/background-jobs.js';
import { organisations } from '../../schema/organisations.js';

afterAll(removeMigrationFolders);

it('adds a server table during upgrade without changing existing organizations', async () => {
  const { db, close } = await openTestDb(migrationsUpTo('0090_invite_mail_begun'));
  try {
    const org = await seedOrganisation(db);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await db.select({ id: organisations.id }).from(organisations)).toContainEqual({
      id: org,
    });
    expect(await db.select().from(backgroundJobs)).toEqual([]);
    expect(LEFT_TABLES).toContainEqual(
      expect.objectContaining({ table: backgroundJobs, is: 'stays' }),
    );
    expect(GIVEN_TABLES.map(({ table }) => getTableName(table))).not.toContain('background_jobs');
  } finally {
    await close();
  }
});
