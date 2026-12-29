import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { BROKEN, EVERY_BLOCK, EVERY_WORD, line, WORDLESS } from './old-pages.js';

const { entries } = JSON.parse(
  readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
) as { entries: { tag: string }[] };
// Found by its name, so a new number for this migration needs no change here.
const mine = entries.findIndex(({ tag }) => tag.endsWith('_search_in_lessons'));

/** As many different words as a page can hold: more than a search column takes. */
const LETTERS = Array.from({ length: 700 }, (_unused, index) =>
  String.fromCodePoint(0x10400 + (index % 40), 0x4e00 + index),
);
const FULL = {
  type: 'doc',
  content: [line(LETTERS.flatMap((one) => LETTERS.slice(0, 80).map((two) => one + two)).join(' '))],
};

let t: OpenTestDb;
const ids = new Map<unknown, string>();

const wordsOf = async (doc: unknown): Promise<string[]> => {
  const { rows } = await t.db.execute<{ words: string[] }>(
    sql`select tsvector_to_array(words) as words from lesson_pages where id = ${ids.get(doc)}`,
  );
  return rows[0].words;
};

beforeAll(async () => {
  t = await openTestDb(migrationsUpTo(entries[mine - 1].tag));
  const { rows } = await t.db.execute<{ id: string }>(
    sql`insert into organisations (name) values ('o') returning id`,
  );
  for (const doc of [EVERY_BLOCK, FULL, ...BROKEN, ...WORDLESS]) {
    const page = await t.db.execute<{ id: string }>(
      sql`insert into lesson_pages (organisation_id, doc)
          values (${rows[0].id}, ${JSON.stringify(doc)}::jsonb) returning id`,
    );
    ids.set(doc, page.rows[0].id);
  }
  await migrate(t.db, { migrationsFolder: MIGRATIONS_FOLDER });
});
afterAll(async () => {
  await t.close();
  removeMigrationFolders();
});

describe('pages written before they could be searched', () => {
  it('have the words of every block, and nothing that is no word of theirs', async () => {
    expect((await wordsOf(EVERY_BLOCK)).sort()).toEqual([...EVERY_WORD].sort());
  });

  it.each(BROKEN.map((doc, index) => [index, doc]))(
    'have the words around a block that is unknown or broken: %i',
    async (_index, doc) => {
      expect(await wordsOf(doc)).toEqual(['goodword']);
    },
  );

  it('have none when nothing of them can be read', async () => {
    for (const doc of WORDLESS) {
      expect(await wordsOf(doc)).toEqual([]);
    }
  });

  it('stop nothing when they are as full as they can be', async () => {
    expect((await wordsOf(FULL)).length).toBeGreaterThan(10_000);
  });
});
