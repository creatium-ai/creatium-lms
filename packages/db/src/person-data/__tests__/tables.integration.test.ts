import { getTableName, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { columnsOf } from '../../move/__tests__/copy.js';
import { GIVEN_TABLES, KEPT_BACK_TABLES } from '../tables.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const given = GIVEN_TABLES.map(({ table }) => getTableName(table));
const listed = [...given, ...KEPT_BACK_TABLES.map(({ table }) => getTableName(table))].sort();

const NAMES_A_PERSON =
  /(^|_)(user|person|people|admin|actor|learner|member|subject|email|principals)(_id|_hash)?$|_by(_\w+)?$/;

/** Columns that sound like a person and are none. */
const NO_PERSON = new Set([
  // The setup step "People", as the first admin answered it.
  'organisation_setups.people',
]);

interface Link {
  from: string;
  to: string;
}

/**
 * The tables that say something about a person: by a column with such a name, by a key to `users`,
 * or by a key to a table that is given, as an attempt is somebody's through its enrollment.
 */
async function personTables(): Promise<string[]> {
  // Views hold nothing of their own.
  const { rows: columns } = await t.db.execute<{ table: string; column: string }>(sql`
    select table_name as "table", column_name as "column"
    from information_schema.columns join information_schema.tables using (table_schema, table_name)
    where table_schema = 'public' and table_type = 'BASE TABLE'`);
  const { rows: links } = await t.db.execute<Link & Record<string, unknown>>(sql`
    select conrelid::regclass::text as "from", confrelid::regclass::text as "to"
    from pg_constraint where contype = 'f'`);
  const byName = columns
    .filter(
      ({ table, column }) => NAMES_A_PERSON.test(column) && !NO_PERSON.has(`${table}.${column}`),
    )
    .map(({ table }) => table);
  const owned = new Set(['users', ...given]);
  const byKey = links.filter(({ to }) => owned.has(to)).map(({ from }) => from);
  return [...new Set(['users', ...byName, ...byKey])].sort();
}

describe('the list of tables with personal data', () => {
  it('says of every table that names a person whether it is given, once', async () => {
    // A new table: add it to one of the files beside tables.ts, or to kept-back-tables.ts.
    expect(listed).toEqual(await personTables());
  });

  it.each([
    ['a key to a person', 'create table new_one (who uuid references users(id))'],
    ['a column with such a name', 'create table new_one (coached_by uuid)'],
    [
      'a key to something of a person',
      'create table new_one (attempt uuid references attempts(id))',
    ],
  ])('finds a new table with %s', async (_, make) => {
    await t.db.execute(sql.raw(make));
    const found = await personTables().finally(() => t.db.execute(sql`drop table new_one`));
    expect(found.filter((table) => !listed.includes(table))).toEqual(['new_one']);
  });

  it('says of every column of a given table whether it is read, once', async () => {
    for (const { table, gives, leaves } of GIVEN_TABLES) {
      const name = getTableName(table);
      // A new column: add it to `gives`, or to `leaves` when it is not for the person.
      expect([...gives, ...leaves].sort(), name).toEqual((await columnsOf(t.db, name)).sort());
    }
  });

  it('has a reason for each, and a name of its own for each given one', () => {
    const reasons = [...GIVEN_TABLES, ...KEPT_BACK_TABLES].map(({ why }) => why);
    expect(reasons.filter((why) => why.trim() === '')).toEqual([]);
    expect(new Set(GIVEN_TABLES.map((one) => one.as)).size).toBe(GIVEN_TABLES.length);
  });

  it('gives no column with a key, a hash, a place in storage or the id of somebody else', () => {
    const wrong = GIVEN_TABLES.flatMap(({ gives }) => gives).filter((name) =>
      /hash|sealed|token|storage|external_id|actor|_by$|prefix/.test(name),
    );
    expect(wrong).toEqual([]);
  });
});
