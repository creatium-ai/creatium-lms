import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import {
  migrationsUpTo,
  removeMigrationFolders,
  seedLegacyPerson,
} from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';
import { pendingImportCodes, users } from '../../schema.js';

afterAll(removeMigrationFolders);

it('adds pending import checks to an existing database without queueing existing people', async () => {
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: { tag: string }[] };
  const index = journal.entries.findIndex(({ tag }) => tag.endsWith('_pending_import_codes'));
  expect(index).toBeGreaterThan(0);
  // A fresh install alone cannot catch a migration timestamp older than the previous release.
  const before = migrationsUpTo(journal.entries[index - 1].tag);
  const { db, close } = await openTestDb(before);
  try {
    const organisationId = await seedOrganisation(db);
    const personId = await seedLegacyPerson(db, organisationId);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await db.$count(users, eq(users.id, personId))).toBe(1);
    expect(await db.$count(pendingImportCodes)).toBe(0);

    await db.insert(pendingImportCodes).values({ organisationId, personId });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await db.select().from(pendingImportCodes)).toMatchObject([
      { organisationId, personId },
    ]);
  } finally {
    await close();
  }
});
