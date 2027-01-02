import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { updatePerson } from '../../people/edit.js';
import { type PeopleActor } from '../../people/types.js';
import { type PersonKey } from '../../person-data/types.js';
import { readPersonData } from '../../person-data/read.js';
import { changeOwnField, createOwnField } from '../change.js';
import { deleteOwnField } from '../delete.js';
import { type OwnFieldRow, type OwnFieldRules } from '../types.js';
import { holdersOf, useOfField } from '../use.js';
import { ownValuesOf } from '../values-read.js';
import { newField } from './seeds.js';

// This needs TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const PEOPLE = 50_000;
const KINDS = ['text', 'number', 'date', 'choice'] as const;
const RULES: OwnFieldRules = { limit: 20, isReserved: () => false };
/** For one person, and for everybody. One that reads the table for each person takes far longer. */
const LIMIT_MS = { one: 500, all: 30_000 };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(`${PEOPLE} people with 20 fields each`, { timeout: 240_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let actor: PeopleActor;
  let person: PersonKey;
  const fields: OwnFieldRow[] = [];

  async function make(at: number): Promise<OwnFieldRow> {
    const kind = KINDS[at % KINDS.length];
    const options = kind === 'choice' ? ['Sales', 'IT', 'HR', 'Law', 'Lab'] : undefined;
    const given = newField({ kind, options, isUnique: at === 0 });
    const made = await createOwnField(db, actor, given, RULES);
    if (!made.ok) {
      throw new Error(made.refused);
    }
    return made.field;
  }

  /** How long it took, in the log too: the numbers of the pull request come from there. */
  async function timed<T>(what: string, limit: number, work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    const result = await work();
    const took = performance.now() - started;
    console.info(`own fields, ${PEOPLE} people: ${what} in ${took.toFixed(0)} ms`);
    expect(took, what).toBeLessThan(limit);
    return result;
  }

  beforeAll(async () => {
    const started = performance.now();
    pg = await openRealPostgres(url as string, 'own_fields_scale');
    db = pg.db as unknown as TestDb;
    const organisationId = await seedOrganisation(db);
    actor = await seedActor(db, organisationId, 'admin');
    for (let at = 0; at < RULES.limit; at += 1) {
      fields.push(await make(at));
    }
    await pg.pool.query(
      `insert into users (organisation_id, email) select $1, 'p' || n || '@example.test'
        from generate_series(1, $2::int) n`,
      [organisationId, PEOPLE - 1],
    );
    await pg.pool.query(
      `insert into person_field_values (field_id, user_id, organisation_id, kind, is_unique,
          text_value, number_value, date_value, option_id)
        select f.id, u.id, f.organisation_id, f.kind, f.is_unique,
          case f.kind when 'text' then substr(md5(u.id::text || f.id), 1, 12) end,
          case f.kind when 'number' then (random() * 100000)::numeric(15, 4) end,
          case f.kind when 'date' then date '2020-01-01' + (random() * 2000)::int end,
          case f.kind when 'choice' then (select o.id from own_field_options o
            where o.field_id = f.id and o.position = u.n % 5) end
        from own_fields f
        join (select id, organisation_id, row_number() over (order by id) as n from users) u
          using (organisation_id)
        where organisation_id = $1`,
      [organisationId],
    );
    await pg.pool.query('vacuum analyze person_field_values');
    await pg.pool.query('vacuum analyze users');
    await pg.pool.query('select pg_stat_reset()');
    person = { organisationId, userId: actor.id };
    console.info(`own fields: filled in ${(performance.now() - started).toFixed(0)} ms`);
  }, 240_000);
  afterAll(() => pg?.close());

  it('is as large as was planned', async () => {
    const { rows } = await pg.pool.query<{ values: string; heap: string; indexes: string }>(
      `select count(*) as values, pg_table_size('person_field_values') / 1048576 as heap,
        pg_indexes_size('person_field_values') / 1048576 as indexes from person_field_values`,
    );
    const [{ values, heap, indexes }] = rows;
    const each = await pg.pool.query<{ name: string; mb: string }>(
      `select indexrelid::regclass::text as name, pg_relation_size(indexrelid) / 1048576 as mb
        from pg_index where indrelid = 'person_field_values'::regclass order by 1`,
    );
    console.info(each.rows.map(({ name, mb }) => `${name} ${mb} MB`).join(', '));
    console.info(`own fields: ${values} values, ${heap} MB of table, ${indexes} MB of indexes`);
    expect(Number(values)).toBe(PEOPLE * RULES.limit);
    expect(Number(heap) + Number(indexes)).toBeLessThan(400);
  });

  it('reads and changes one person without reading the others', async () => {
    const { organisationId, userId } = person;
    const read = await timed('one person read', LIMIT_MS.one, () =>
      ownValuesOf(db, organisationId, userId, 'all'),
    );
    expect(read).toHaveLength(RULES.limit);
    const ownFields = fields
      .filter(({ kind }) => kind === 'text')
      .map(({ id }) => ({ id, value: `new ${id}` }));
    const saved = await timed(
      '5 values of one person saved, one of them unique',
      LIMIT_MS.one,
      () => updatePerson(db, actor, policy('people'), userId, { ownFields }),
    );
    expect(saved).toMatchObject({ ok: true });
    const given: string[] = [];
    await timed('the file of one person read', LIMIT_MS.one * 4, () =>
      readPersonData(db, { ...person, isOneself: true }, ({ as }, rows) => {
        given.push(...rows.map(() => as));
      }),
    );
    expect(given.filter((as) => as === 'own_fields')).toHaveLength(RULES.limit);
  });

  // The list and the file come later. These are the queries they will need, on the same indexes.
  it('finds and orders a page of 50, and reads everything for a file', async () => {
    const [text, number, day] = fields;
    const page = async (what: string, query: string, given: unknown[]) => {
      const { rows: plan } = await pg.pool.query<{ 'QUERY PLAN': string }>(
        `explain ${query}`,
        given,
      );
      const lines = plan.map((line) => line['QUERY PLAN']).join('\n');
      console.info(
        `own fields: ${what} reads ${[...lines.matchAll(/using (\w+)|on (\w+_\w+)/g)].map(([, one, other]) => one ?? other).join(', ')}`,
      );
      return timed(what, LIMIT_MS.one, async () => (await pg.pool.query(query, given)).rows);
    };
    const middle = `select v.user_id, u.email from person_field_values v join users u on u.id = v.user_id
      where v.field_id = $1 and v.number_value between 40000 and 60000
      order by v.number_value, v.user_id limit 50`;
    expect(await page('a page filtered and ordered by a number', middle, [number.id])).toHaveLength(
      50,
    );
    const since = `select v.user_id, u.email from person_field_values v join users u on u.id = v.user_id
      where v.field_id = $1 and v.date_value < date '2023-01-01'
      order by v.date_value, v.user_id limit 50`;
    expect(await page('a page filtered and ordered by a date', since, [day.id])).toHaveLength(50);
    const same = `select v.user_id, u.email from person_field_values v join users u on u.id = v.user_id
      where v.field_id = $1 and lower(v.text_value) = lower($2)`;
    const [{ text_value: known }] = (
      await pg.pool.query<{ text_value: string }>(
        'select text_value from person_field_values where field_id = $1 limit 1',
        [text.id],
      )
    ).rows;
    expect(await page('one number found', same, [text.id, known.toUpperCase()])).toHaveLength(1);
    const ordered = `select v.user_id, u.email from person_field_values v join users u on u.id = v.user_id
      where v.field_id = $1 and v.text_value is not null
      order by lower(v.text_value), v.user_id limit 50`;
    expect(await page('a page ordered by a text', ordered, [text.id])).toHaveLength(50);
    const list = fields.find(({ kind }) => kind === 'choice') as OwnFieldRow;
    const chosen = `select u.id, u.email from users u
      where u.organisation_id = $1 and exists (select from person_field_values v
        where v.user_id = u.id and v.field_id = $3 and v.option_id = $2)
      order by lower(coalesce(u.display_name, u.email)), u.id limit 50`;
    const given = [person.organisationId, list.options[0].id, list.id];
    expect(await page('a page with one choice, ordered by name', chosen, given)).toHaveLength(50);
    let read = 0;
    await timed('every value of everybody read, 1,000 people at a time', LIMIT_MS.all, async () => {
      for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
        const { rows } = await pg.pool.query<{ id: string; own: object }>(
          `select u.id, (select jsonb_object_agg(v.field_id,
              coalesce(v.text_value, v.number_value::text, v.date_value::text, v.option_id::text))
              from person_field_values v where v.user_id = u.id) as own
            from users u where u.organisation_id = $1 and u.id > $2 order by u.id limit 1000`,
          [person.organisationId, after],
        );
        if (rows.length === 0) {
          return;
        }
        read += rows.reduce((sum, { own }) => sum + Object.keys(own).length, 0);
        after = rows[rows.length - 1].id;
      }
    });
    expect(read).toBe(PEOPLE * RULES.limit);
  });

  it('counts, renames a choice and deletes for everybody', async () => {
    const { organisationId } = person;
    const list = fields.find(({ kind }) => kind === 'choice') as OwnFieldRow;
    const use = await timed('people with a value counted, by choice', LIMIT_MS.all, () =>
      useOfField(db, organisationId, list.id),
    );
    expect(use?.people).toBe(PEOPLE);
    expect(use?.options.map(({ people }) => people)).toEqual(Array(5).fill(PEOPLE / 5));
    const [first, ...rest] = list.options;
    const options = [{ ...first, name: 'Field sales' }, ...rest];
    const renamed = await timed('a choice renamed', LIMIT_MS.one, () =>
      changeOwnField(db, actor, list.id, { revision: 0, options }, RULES),
    );
    expect(renamed).toMatchObject({ ok: true });
    const asked = { revision: 1, options: options.slice(1) };
    const refused = await timed(`asked who has a choice, ${PEOPLE / 5} people`, LIMIT_MS.all, () =>
      changeOwnField(db, actor, list.id, asked, RULES),
    );
    const seenPeopleHash = refused.ok ? undefined : (refused.lost?.peopleHash ?? undefined);
    const without = { ...asked, seenPeopleHash };
    const taken = await timed(`a choice taken from ${PEOPLE / 5} people`, LIMIT_MS.all, () =>
      changeOwnField(db, actor, list.id, without, RULES),
    );
    expect(taken).toMatchObject({ ok: true });
    const off = { revision: 0, isUnique: false } as const;
    const open = await timed('a field no longer unique', LIMIT_MS.all, () =>
      changeOwnField(db, actor, fields[0].id, off, RULES),
    );
    expect(open).toMatchObject({ ok: true });
    const held = await timed(`what stands for ${PEOPLE} people`, LIMIT_MS.all, () =>
      holdersOf(db, fields[0].id),
    );
    expect(held.people).toBe(PEOPLE);
    const seen = { revision: 1, peopleHash: held.peopleHash ?? undefined };
    const gone = await timed('a field deleted with its values', LIMIT_MS.all, () =>
      deleteOwnField(db, actor, fields[0].id, seen),
    );
    expect(gone).toEqual({ ok: true });
  });

  // Every index costs room and time with each save, so one that nothing reads would have to go.
  it('has no index that none of this used', async () => {
    const unused = async () => {
      const { rows } = await pg.pool.query<{ name: string; scans: string }>(
        `select indexrelname as name, idx_scan as scans from pg_stat_user_indexes
          where relname = 'person_field_values' order by 1`,
      );
      return { rows, names: rows.filter(({ scans }) => scans === '0').map(({ name }) => name) };
    };
    // Postgres counts a moment later. The unique one is there to refuse, whether it is read or not.
    await vi.waitFor(
      async () =>
        expect((await unused()).names.filter((name) => !name.endsWith('unique_text'))).toEqual([]),
      { timeout: 15_000, interval: 500 },
    );
    const { rows } = await unused();
    console.info(
      `own fields: ${rows.map(({ name, scans }) => `${name} read ${scans}`).join(', ')}`,
    );
  });
});
