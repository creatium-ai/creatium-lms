import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { madeField } from '../../own-fields/__tests__/seeds.js';
import { deleteOwnField } from '../../own-fields/delete.js';
import { type OwnFieldRow } from '../../own-fields/types.js';
import { type Value } from '../../own-fields/value.js';
import { ownValuesOf } from '../../own-fields/values-read.js';
import { personFieldValues, users } from '../../schema.js';
import { type ImportedChange } from '../import-changes.js';
import { peopleAt } from '../import-here.js';
import { importPeople, type ImportedPerson } from '../import.js';
import { type PeopleActor } from '../types.js';

const RULES = { people: policy('people'), roles: policy('roles') };

let t: OpenTestDb;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
});

const run = (people: ImportedPerson[], changes: ImportedChange[] = []) =>
  importPeople(t.db, admin, RULES, { people, changes, existing: 0 });
const someone = (ownFields: ImportedPerson['ownFields'], email = `${randomUUID()}@a.test`) => ({
  email,
  displayName: null,
  ownFields,
});
/** People who are added with these texts in the field. */
async function having(field: OwnFieldRow, ...texts: string[]): Promise<string[]> {
  const outcome = await run(texts.map((value) => someone([{ id: field.id, value }])));
  if (!outcome.ok) {
    throw new Error(outcome.refused);
  }
  return outcome.added.map(({ id }) => id);
}
const valuesOf = async (userId: string) =>
  (await ownValuesOf(t.db, admin.organisationId, userId, 'all'))?.map(({ value }) => value);
type To = Omit<ImportedChange, 'before'>;
async function changeOf(userId: string, to: To): Promise<ImportedChange> {
  const people = await t.db.query.users.findMany();
  const { email } = people.find(({ id }) => id === userId) ?? { email: '' };
  const before = (await peopleAt(t.db, admin.organisationId, [email])).get(email);
  if (!before) {
    throw new Error('nobody has this email');
  }
  return { before, ...to };
}
const gives = (id: string, value: Value, was: Value | null = null): To => ({
  ownFields: [{ id, value, was }],
});
const everything = async () => [
  await t.db.select().from(users).orderBy(users.id),
  await t.db
    .select()
    .from(personFieldValues)
    .orderBy(personFieldValues.fieldId, personFieldValues.userId),
  await auditAbout(t.db, admin.organisationId),
];

describe('own fields of people a file adds', () => {
  it('are saved by their kind, and recorded without what is in them', async () => {
    const text = await madeField(t.db, admin);
    const number = await madeField(t.db, admin, { kind: 'number' });
    const list = await madeField(t.db, admin, { kind: 'choice', options: ['Sales', 'IT'] });
    const given = [
      { id: text.id, value: 'O\'Neil "7" \\ {a,b}, NULL' },
      { id: number.id, value: -12.0005 },
      { id: list.id, value: list.options[1].id },
    ];
    const outcome = await run([
      someone(given),
      someone([{ id: number.id, value: 7 }]),
      someone([]),
    ]);
    const [all, one, none] = outcome.ok ? outcome.added.map(({ id }) => id) : [];
    expect(await ownValuesOf(t.db, admin.organisationId, all, 'all')).toEqual(given);
    expect(await valuesOf(one)).toEqual([7]);
    expect(await valuesOf(none)).toEqual([]);

    const records = await auditAbout(t.db, all);
    expect(records.map(({ action }) => action)).toEqual(['person.created', 'person.updated']);
    const { changed, ownFields } = records[1].details as { changed: string[]; ownFields: string[] };
    expect(changed).toEqual(['ownFields']);
    expect([...ownFields].sort()).toEqual(given.map(({ id }) => id).sort());
    expect(await auditAbout(t.db, none)).toHaveLength(1);
  });

  it('are a day for a date', async () => {
    const { id } = await madeField(t.db, admin, { kind: 'date' });
    const outcome = await run([someone([{ id, value: '1998-03-01' }])]);
    expect(await valuesOf(outcome.ok ? outcome.added[0].id : '')).toEqual(['1998-03-01']);
  });
});

describe('own fields of people who are here', () => {
  it('are replaced with the name in one record, and nothing else changes', async () => {
    const field = await madeField(t.db, admin);
    const other = await madeField(t.db, admin);
    const [ada, max] = await having(field, 'A', 'B');
    await run([], [await changeOf(ada, gives(other.id, 'stays'))]);
    const already = (await auditAbout(t.db, ada)).length;

    const to = { displayName: 'Ada', ...gives(field.id, 'C', 'A') };
    expect(await run([], [await changeOf(ada, to)])).toEqual({ ok: true, added: [], changed: 1 });
    expect((await valuesOf(ada))?.sort()).toEqual(['C', 'stays']);
    expect(await valuesOf(max)).toEqual(['B']);
    expect((await auditAbout(t.db, ada)).slice(already)).toMatchObject([
      {
        action: 'person.updated',
        details: { changed: ['displayName', 'ownFields'], ownFields: [field.id] },
      },
    ]);
  });

  it('change no more when somebody gave them the same since', async () => {
    const field = await madeField(t.db, admin);
    const [ada] = await having(field, 'A');
    const already = await auditAbout(t.db, ada);
    expect(await run([], [await changeOf(ada, gives(field.id, 'A', 'old'))])).toMatchObject({
      ok: true,
    });
    expect(await auditAbout(t.db, ada)).toEqual(already);
  });

  it('can go round between people where no two can have the same', async () => {
    const field = await madeField(t.db, admin, { isUnique: true });
    const ids = await having(field, '1', '2', '3');
    const round = [
      await changeOf(ids[0], gives(field.id, '2', '1')),
      await changeOf(ids[1], gives(field.id, '3', '2')),
      await changeOf(ids[2], gives(field.id, '1', '3')),
    ];
    expect(await run([], round)).toMatchObject({ ok: true, changed: 3 });
    expect(await Promise.all(ids.map(valuesOf))).toEqual([['2'], ['3'], ['1']]);
  });
});

describe('nothing of the file is saved', () => {
  it('when somebody changed the value since', async () => {
    const field = await madeField(t.db, admin);
    const [ada] = await having(field, 'theirs');
    const change = await changeOf(ada, { displayName: 'Ada', ...gives(field.id, 'mine', 'seen') });
    const before = await everything();
    expect(await run([someone([])], [change])).toEqual({ ok: false, refused: 'changed_since' });
    expect(await everything()).toEqual(before);
  });

  it.each([
    ['somebody else has the text', ['A-17']],
    ['two lines have it', ['b-1', 'B-1']],
  ])('when %s, in whatever letter case', async (_what, texts) => {
    const field = await madeField(t.db, admin, { isUnique: true });
    await having(field, 'a-17');
    const before = await everything();
    const people = texts.map((value) => someone([{ id: field.id, value }]));
    expect(await run(people)).toEqual({ ok: false, refused: 'changed_since' });
    expect(await everything()).toEqual(before);
  });

  it('when a field or a choice is gone, or is of another field or company', async () => {
    const [one, two] = [
      await madeField(t.db, admin, { kind: 'choice', options: ['A'] }),
      await madeField(t.db, admin, { kind: 'choice', options: ['A'] }),
    ];
    const gone = await madeField(t.db, admin);
    await deleteOwnField(t.db, admin, gone.id, { revision: 0 });
    const stranger = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
    const theirs = await madeField(t.db, stranger);
    const before = await everything();
    for (const given of [
      { id: gone.id, value: 'x' },
      { id: theirs.id, value: 'x' },
      { id: one.id, value: two.options[0].id },
      { id: one.id, value: randomUUID() },
    ]) {
      expect(await run([someone([given])])).toEqual({ ok: false, refused: 'gone' });
    }
    expect(await everything()).toEqual(before);
  });

  it('when a value is of another kind, which whoever asks has to rule out', async () => {
    const { id } = await madeField(t.db, admin, { kind: 'number' });
    const person = await seedPerson(t.db, admin.organisationId);
    await expect(run([], [await changeOf(person, gives(id, 'seven'))])).rejects.toThrow(
      'own_value_wrong',
    );
    expect(await valuesOf(person)).toEqual([]);
  });
});
