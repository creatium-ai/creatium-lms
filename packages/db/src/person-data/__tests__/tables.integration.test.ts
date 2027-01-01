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

const NAMES_A_PERSON = [
  /(^|_)(user|person|people|admin|actor|learner|member|subject|email|principals)(_ids?|_hash)?$/,
  /(^|_)(owner|author|manager|assignee|creator|reviewer|participant)(_ids?)?$/,
  /(^|_)(emails|email_address|username)$|_by(_\w+)?$/,
  /(^|_)(attempt|enroll?ment|registration|launch)_ids?$/,
];

/** Columns that sound like a person and are none. */
const NO_PERSON = new Set([
  // The setup step "People", as the first admin answered it.
  'organisation_setups.people',
  // The transaction that wrote the row.
  'mail_queue_look.written_by',
]);

interface Link {
  from: string;
  to: string;
}

const WITHOUT_KEY = [
  'owner_id',
  'author_id',
  'manager_id',
  'assignee_id',
  'creator_id',
  'reviewer_id',
  'participant_id',
  'user_ids',
  'emails',
  'email_address',
  'username',
  'attempt_id',
  'enrolment_id',
  'enrollment_id',
  'registration_id',
  'launch_id',
];

/**
 * A key can name someone indirectly, even through a row left out of the file, such as an invite.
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
      ({ table, column }) =>
        NAMES_A_PERSON.some((pattern) => pattern.test(column)) &&
        !NO_PERSON.has(`${table}.${column}`),
    )
    .map(({ table }) => table);
  const personal = KEPT_BACK_TABLES.filter(({ is }) => is !== 'company');
  const owned = new Set([...given, ...personal.map(({ table }) => getTableName(table))]);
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
    ['a key to something of a person', 'create table new_one (item uuid references attempts(id))'],
    ['a key to an invitation', 'create table new_one (item uuid references person_invites(id))'],
    ['a key to a launch', 'create table new_one (item uuid references scorm_launches(id))'],
    ...WITHOUT_KEY.map((name) => [name, `create table new_one (${name} text)`]),
  ])('finds a new table with %s', async (_, make) => {
    await t.db.execute(sql.raw(make));
    const found = await personTables().finally(() => t.db.execute(sql`drop table new_one`));
    expect(found.filter((table) => !listed.includes(table))).toEqual(['new_one']);
  });

  it('orders by a time column except for survey outcomes and answers to polls, which have none', () => {
    for (const { table, time } of GIVEN_TABLES) {
      if (time === null) {
        expect(['survey_asked', 'poll_answers']).toContain(getTableName(table));
        continue;
      }
      expect(time.table).toBe(table);
      expect(time.dataType).toBe('date');
    }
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
