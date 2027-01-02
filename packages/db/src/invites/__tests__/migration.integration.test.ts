import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, describe, expect, it } from 'vitest';
import {
  migrationBefore,
  migrationsUpTo,
  removeMigrationFolders,
  seedLegacyPerson,
} from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, seedOrganisation } from '../../__tests__/test-db.js';

afterAll(removeMigrationFolders);

describe('the person_invites migration', () => {
  it('adds an empty table to an install that already has people, and changes nobody', async () => {
    const t = await openTestDb(migrationsUpTo(migrationBefore('_person_invites')));
    try {
      const org = await seedOrganisation(t.db);
      const id = await seedLegacyPerson(t.db, org, { email: 'before@example.com' });

      await migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });

      const people = await t.db.execute(sql`select id, email, status from users`);
      expect(people.rows).toEqual([{ id, email: 'before@example.com', status: 'invited' }]);
      const invites = await t.db.execute(sql`select count(*)::int as n from person_invites`);
      expect(invites.rows).toEqual([{ n: 0 }]);
    } finally {
      await t.close();
    }
  });

  it('only adds: it creates the table and its indexes, and alters nothing that was there', () => {
    const journal = JSON.parse(
      readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
    ) as { entries: { tag: string }[] };
    const tag = journal.entries.find((entry) => entry.tag.endsWith('_person_invites'))?.tag;
    const statements = readFileSync(join(MIGRATIONS_FOLDER, `${tag}.sql`), 'utf8')
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim().split('\n')[0]);

    for (const first of statements) {
      expect(first).toMatch(
        /^(CREATE TABLE "person_invites"|ALTER TABLE "person_invites" ADD CONSTRAINT|CREATE UNIQUE INDEX "person_invites_)/,
      );
    }
  });
});
