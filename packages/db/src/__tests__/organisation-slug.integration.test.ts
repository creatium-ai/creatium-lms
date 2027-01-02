import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findOrganisationBySlug } from '../index.js';
import { brandLogos, brandLooks, learnerBackgrounds, organisations } from '../schema.js';
import { migrationsUpTo, removeMigrationFolders } from './migrations-up-to.js';
import { MIGRATIONS_FOLDER, openTestDb, SQLSTATE, sqlStateOf, type OpenTestDb } from './test-db.js';

afterAll(removeMigrationFolders);

it('leaves existing organisations without a slug on upgrade', async () => {
  const { db, close } = await openTestDb(migrationsUpTo('0040_ai_coaches'));
  try {
    await db.execute(sql`insert into organisations (name) values ('First'), ('Second')`);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    const rows = await db.execute(sql`select name, slug from organisations order by name`);
    expect(rows.rows).toEqual([
      { name: 'First', slug: null },
      { name: 'Second', slug: null },
    ]);
  } finally {
    await close();
  }
});

describe('organisation slugs', () => {
  let t: OpenTestDb;
  beforeAll(async () => {
    t = await openTestDb();
  });
  afterAll(() => t.close());

  const add = (slug: string | null) => t.db.insert(organisations).values({ name: 'Test', slug });

  it('allows multiple nulls and reserves each slug for one organisation', async () => {
    await add(null);
    await add(null);
    await add('1-a');
    await add('z'.repeat(40));
    expect(await sqlStateOf(add('1-a'))).toBe(SQLSTATE.unique);
  });

  it.each([
    '',
    'ab',
    'a'.repeat(41),
    '-abc',
    'abc-',
    'a--b',
    'Abc',
    'ábc',
    'a_b',
    'a.b',
    'ab c',
    'abc\n',
  ])('refuses an invalid slug %j in the database', async (slug) => {
    expect(await sqlStateOf(add(slug))).toBe(SQLSTATE.check);
  });

  it('looks up an exact slug and returns only the public sign-in details', async () => {
    const [first, second] = await t.db
      .insert(organisations)
      .values([
        { name: 'First', slug: 'first-1' },
        // The sign-in page is drawn in the language of the company, before anybody signs in.
        { name: 'Second', slug: 'second-2', language: 'es' },
      ])
      .returning();
    const look = { mainColor: '#123456', accentColor: '#ABCDEF' };
    const picture = {
      organisationId: second.id,
      contentType: 'image/png' as const,
      bytes: Buffer.from('picture'),
    };
    await t.db.insert(brandLooks).values({ organisationId: second.id, ...look });
    await t.db.insert(learnerBackgrounds).values(picture);
    const [logo] = await t.db.insert(brandLogos).values(picture).returning();

    expect(await findOrganisationBySlug(t.db, 'second-2')).toStrictEqual({
      id: second.id,
      name: 'Second',
      language: 'es',
      look,
      logo: { version: logo.version },
      icon: null,
      signIn: null,
    });
    expect(await findOrganisationBySlug(t.db, 'first-1')).toStrictEqual({
      id: first.id,
      name: 'First',
      language: null,
      look: null,
      logo: null,
      icon: null,
      signIn: null,
    });
    expect(await findOrganisationBySlug(t.db, 'First-1')).toBeUndefined();
    expect(await findOrganisationBySlug(t.db, 'second')).toBeUndefined();
  });
});
