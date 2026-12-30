import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, expect, it } from 'vitest';
import { getMcpSettings } from '../mcp-settings.js';
import { migrationsUpTo, removeMigrationFolders } from './migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from './test-db.js';

afterAll(removeMigrationFolders);

// Found by name, not by number: the number changes when another migration lands first.
function lastBeforeToolGroups(): string {
  const file = join(MIGRATIONS_FOLDER, 'meta', '_journal.json');
  const { entries } = JSON.parse(readFileSync(file, 'utf8')) as { entries: { tag: string }[] };
  return entries[entries.findIndex(({ tag }) => tag.endsWith('_mcp_tool_groups')) - 1].tag;
}

it('starts a company that has settings already with people and progress off, and keeps the rest', async () => {
  const { db, close } = await openTestDb(migrationsUpTo(lastBeforeToolGroups()));
  try {
    const organisationId = await seedOrganisation(db);
    await db.execute(
      sql`insert into mcp_settings (organisation_id, enabled, chatgpt, claude, version)
          values (${organisationId}, true, false, true, 4)`,
    );

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    expect(await getMcpSettings(db, organisationId)).toEqual({
      enabled: true,
      chatgpt: false,
      claude: true,
      groupsOff: ['people', 'progress'],
      write: false,
      version: 4,
    });
  } finally {
    await close();
  }
});
