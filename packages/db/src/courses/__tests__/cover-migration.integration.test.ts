import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';

interface JournalEntry {
  tag: string;
  when: number;
}

const journal = JSON.parse(
  readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
) as { entries: JournalEntry[] };
// Found by its name, so a new number for this migration needs no change here.
const mine = journal.entries.findIndex((entry) => entry.tag.endsWith('_course_cover'));
const earlier = journal.entries.slice(0, Math.max(mine, 0));
const ADDRESS = 'https://images.example.test/a.webp';

let t: OpenTestDb;
let org: string;

const idOf = (result: { rows: unknown[] }) => (result.rows[0] as { id: string }).id;
const upgrade = () => migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });
const setOn = (title: string, column: 'cover_photo' | 'cover_version', value: string) =>
  t.db.execute(sql`update courses set ${sql.identifier(column)} = ${value} where title = ${title}`);

beforeEach(async () => {
  t = await openTestDb(migrationsUpTo(earlier[earlier.length - 1]?.tag ?? ''));
  org = idOf(await t.db.execute(sql`insert into organisations (name) values ('o') returning id`));
  await t.db.execute(sql`insert into courses (organisation_id, title, thumbnail_url)
                         values (${org}, 'Plain', null), (${org}, 'Pictured', ${ADDRESS})`);
});
afterEach(() => t.close());
afterAll(removeMigrationFolders);

describe('the migration that lets a picture be chosen for a course', () => {
  it('is dated after every migration before it, so an upgrade does not skip it', () => {
    expect(mine).toBeGreaterThan(0);
    const latestBefore = Math.max(...earlier.map((entry) => entry.when));
    expect(journal.entries[mine].when).toBeGreaterThan(latestBefore);
  });

  it('leaves the picture of every course from before as it was', async () => {
    await upgrade();
    const after = await t.db.execute(
      sql`select title, thumbnail_url, cover_photo, cover_version from courses order by title`,
    );
    const none = { cover_photo: null, cover_version: null };
    expect(after.rows).toEqual([
      { title: 'Pictured', thumbnail_url: ADDRESS, ...none },
      { title: 'Plain', thumbnail_url: null, ...none },
    ]);
  });

  it('keeps a course to one picture, and a photo to a plain name', async () => {
    await upgrade();
    await expect(setOn('Pictured', 'cover_photo', 'desk-forest')).rejects.toThrow();
    await expect(setOn('Plain', 'cover_photo', '../desk')).rejects.toThrow();
    await setOn('Plain', 'cover_photo', 'desk-forest');
    await expect(setOn('Plain', 'cover_version', crypto.randomUUID())).rejects.toThrow();
  });
});
