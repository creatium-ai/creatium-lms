import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { madeField, RULES as FIELD_RULES } from '../../own-fields/__tests__/seeds.js';
import { changeOwnField } from '../../own-fields/change.js';
import { deleteOwnField } from '../../own-fields/delete.js';
import { type OwnFieldRow, type OwnFieldRules } from '../../own-fields/types.js';
import { type Value } from '../../own-fields/value.js';
import { personFieldValues } from '../../schema.js';
import { type ImportedChange } from '../import-changes.js';
import { peopleAt } from '../import-here.js';
import { importPeople, type ImportedPerson } from '../import.js';
import { type PeopleActor } from '../types.js';

// These need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const RULES = { people: policy('people'), roles: policy('roles') };
const GONE = { ok: false, refused: 'gone' };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('own fields in a file', { timeout: 300_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let one: PeopleActor;
  let two: PeopleActor;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'import_own_values');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());
  beforeEach(async () => {
    const org = await seedOrganisation(db);
    [one, two] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
  });

  const run = (on: TestDb, by: PeopleActor, people: ImportedPerson[], changes?: ImportedChange[]) =>
    importPeople(on, by, RULES, { people, changes, existing: 0 });
  const giving = (email: string, id: string, value: Value): ImportedPerson[] => [
    { email, displayName: null, ownFields: [{ id, value }] },
  ];

  it('one text in two files at one moment is for the first', async () => {
    const { id } = await madeField(db, one, { isUnique: true });
    const second = await whileChanging(
      pg,
      (tx) => run(partOf(tx), one, giving('a@example.test', id, 'A-17')),
      () => run(db, two, giving('b@example.test', id, 'a-17')),
    );
    expect(second).toEqual({ ok: false, refused: 'changed_since' });
    const rows = await db.select().from(personFieldValues).where(eq(personFieldValues.fieldId, id));
    expect(rows).toMatchObject([{ textValue: 'A-17' }]);
  });

  it('a field, or a choice, that is being deleted is gone for the file', async () => {
    const text = await madeField(db, one);
    const list = await madeField(db, one, { kind: 'choice', options: ['A', 'B'] });
    const [first, last] = list.options;
    const withoutField = await whileChanging(
      pg,
      (tx) => deleteOwnField(partOf(tx), two, text.id, { revision: 0 }),
      () => run(db, one, giving('a@example.test', text.id, 'x')),
    );
    expect(withoutField).toEqual(GONE);
    const withoutChoice = await whileChanging(
      pg,
      (tx) =>
        changeOwnField(partOf(tx), two, list.id, { revision: 0, options: [last] }, FIELD_RULES),
      () => run(db, one, giving('b@example.test', list.id, first.id)),
    );
    expect(withoutChoice).toEqual(GONE);
  });

  const PEOPLE = 20_000;
  const FIELDS: OwnFieldRules = { limit: 20, isReserved: () => false };
  const KINDS = ['text', 'number', 'date', 'choice'] as const;
  // One that asks for each person takes far longer.
  const LIMIT_MS = 120_000;

  async function twenty(): Promise<OwnFieldRow[]> {
    const fields: OwnFieldRow[] = [];
    for (let at = 0; at < FIELDS.limit; at += 1) {
      const kind = KINDS[at % KINDS.length];
      const options = kind === 'choice' ? ['A', 'B', 'C'] : undefined;
      fields.push(await madeField(db, one, { kind, options, isUnique: at === 0 }, FIELDS));
    }
    return fields;
  }
  /** What person `n` has. Of the first field, nobody has what another has. */
  const valueFor = ({ kind, options }: OwnFieldRow, n: number): Value =>
    ({
      text: `E-${n}`,
      number: n / 4,
      date: `20${10 + (n % 20)}-03-01`,
      choice: options[n % 3]?.id,
    })[kind];
  async function timed<T>(what: string, work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    const result = await work();
    const took = performance.now() - started;
    console.info(`own fields, ${PEOPLE} people in a file: ${what} in ${took.toFixed(0)} ms`);
    expect(took, what).toBeLessThan(LIMIT_MS);
    return result;
  }

  it(`gives ${PEOPLE} people 20 fields each, and then something else`, async () => {
    const fields = await twenty();
    const own = (n: number) => fields.map((field) => ({ id: field.id, value: valueFor(field, n) }));
    const plain = Array.from({ length: PEOPLE }, (_, n) => ({
      email: `p${n}@example.test`,
      displayName: null,
    }));
    const elsewhere = await seedActor(db, await seedOrganisation(db), 'admin');
    await timed('added without own fields', () => run(db, elsewhere, plain));
    const people = plain.map((person, n) => ({ ...person, ownFields: own(n) }));
    const first = await timed('added with 20 values each', () => run(db, one, people));
    expect(first.ok && first.added.length).toBe(PEOPLE);
    const before = await db.$count(personFieldValues);

    // Everybody gets what the next one had, the number that only one can have too.
    const here = await peopleAt(
      db,
      one.organisationId,
      plain.map(({ email }) => email),
    );
    const changes = plain.map(({ email }, n): ImportedChange => {
      const next = own((n + 1) % PEOPLE);
      const ownFields = own(n).map(({ id, value: was }, at) => ({
        ...{ id, was },
        value: next[at].value,
      }));
      return { before: here.get(email)!, ownFields };
    });
    const second = await timed('changed in 20 fields each', () => run(db, two, [], changes));
    expect(second).toEqual({ ok: true, added: [], changed: PEOPLE });
    expect(await db.$count(personFieldValues)).toBe(before);
    const { rows } = await pg.pool.query<{ email: string; text: string }>(
      `select u.email, v.text_value as text from person_field_values v
        join users u on u.id = v.user_id where v.field_id = $1`,
      [fields[0].id],
    );
    const texts = new Map(rows.map(({ email, text }) => [email, text]));
    const wrong = plain.filter(({ email }, n) => texts.get(email) !== `E-${(n + 1) % PEOPLE}`);
    expect(wrong).toEqual([]);
  });
});
