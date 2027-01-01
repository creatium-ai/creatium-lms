import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { findReminderSettings } from '../settings.js';

afterAll(removeMigrationFolders);

it('keeps learner reminders on without opting existing companies into manager emails', async () => {
  const { db, close } = await openTestDb(migrationsUpTo('0096_lesson_page_versions'));
  try {
    const org = await seedOrganisation(db);
    await db.execute(sql`insert into due_reminder_settings
      (organisation_id, enabled, days_before, days_after) values (${org}, true, '{14}', '{3}')`);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await findReminderSettings(db, org)).toEqual({
      enabled: true,
      managers: false,
      completions: false,
      daysBefore: [14],
      daysAfter: [3],
    });
    // A server that still uses the old columns can also save settings after the upgrade.
    const other = await seedOrganisation(db);
    await db.execute(sql`insert into due_reminder_settings
      (organisation_id, enabled, days_before, days_after) values (${other}, true, '{7}', '{1}')`);
    expect(await findReminderSettings(db, other)).toMatchObject({
      ...{ enabled: true, managers: false, completions: false },
    });
  } finally {
    await close();
  }
});
