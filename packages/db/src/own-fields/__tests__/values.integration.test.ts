import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, personRow, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { updatePerson, type PersonChanges } from '../../people/edit.js';
import { type PeopleActor } from '../../people/types.js';
import { personFieldValues } from '../../schema.js';
import { changeOwnField } from '../change.js';
import { type OwnFieldRow } from '../types.js';
import { ownValuesOf } from '../values-read.js';
import { madeField, RULES } from './seeds.js';

let t: OpenTestDb;
let actor: PeopleActor;
let person: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  actor = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
  person = await seedPerson(t.db, actor.organisationId);
});

const save = (given: PersonChanges, id = person, by = actor) =>
  updatePerson(t.db, by, policy('people'), id, given);
const set = (id: string, value: string | number | null, who = person) =>
  save({ ownFields: [{ id, value }] }, who);
const values = (who = person, sees: 'all' | 'opened' = 'all') =>
  ownValuesOf(t.db, actor.organisationId, who, sees);
const refusal = (reason: string, ...ownFields: string[]) => ({
  ok: false,
  refused: reason,
  ownFields,
});
const lists = () => madeField(t.db, actor, { kind: 'choice', options: ['Sales', 'IT'] });

describe('the values of a person', () => {
  it('are saved by their kind, in one record that holds none of them', async () => {
    const text = await madeField(t.db, actor);
    const number = await madeField(t.db, actor, { kind: 'number' });
    const date = await madeField(t.db, actor, { kind: 'date' });
    const given = [
      { id: text.id, value: '00123' },
      { id: number.id, value: -12.5 },
      { id: date.id, value: '2026-12-28' },
    ];
    const outcome = await save({ displayName: 'Ada', ownFields: given });
    expect(outcome).toMatchObject({ ok: true, person: { displayName: 'Ada' } });
    expect(await values()).toEqual(given);
    expect(await auditAbout(t.db, person)).toMatchObject([
      {
        action: 'person.updated',
        details: { changed: ['displayName', 'ownFields'], ownFields: given.map(({ id }) => id) },
      },
    ]);
  });

  it('are a choice of the list, replaced and taken away', async () => {
    const { id, options } = await lists();
    await set(id, options[0].id);
    await set(id, options[1].id.toUpperCase());
    expect(await values()).toEqual([{ id, value: options[1].id }]);
    await set(id, null);
    expect(await values()).toEqual([]);
    await set(id, null);
    expect(await auditAbout(t.db, person)).toHaveLength(3);
  });

  it('are nothing at all in a company without fields', async () => {
    expect(await values()).toBeUndefined();
  });

  it('are left out for a field that is not open to whoever only reads', async () => {
    const hidden = await madeField(t.db, actor);
    await set(hidden.id, 'secret');
    expect(await values(person, 'opened')).toBeUndefined();
    const open = await madeField(t.db, actor, { managersSee: true });
    await set(open.id, 'open');
    expect(await values(person, 'opened')).toEqual([{ id: open.id, value: 'open' }]);
    expect(await values()).toHaveLength(2);
  });
});

describe('a value is refused', () => {
  it.each([
    ['text', 5],
    ['number', '5'],
    ['number', 1.23456],
    ['number', 100_000_000_000],
    ['date', '2026-02-30'],
    ['date', '28.12.2026'],
    ['date', 20261228],
    ['choice', 'Sales'],
  ] as const)('that is no %s: %s', async (kind, value) => {
    const field = kind === 'choice' ? await lists() : await madeField(t.db, actor, { kind });
    expect(await set(field.id, value)).toEqual(refusal('own_value_wrong', field.id));
    expect(await values()).toEqual([]);
  });

  it('that is a choice of another list', async () => {
    const [field, other] = [await lists(), await lists()];
    expect(await set(field.id, other.options[0].id)).toEqual(refusal('own_choice_gone', field.id));
  });

  it('that is a choice somebody deleted since, also when a new one has its name', async () => {
    const { id, options } = await lists();
    const [sales, it] = options;
    const again = [{ key: randomUUID(), name: sales.name }, it];
    for (const [revision, given] of [[it], again].entries()) {
      const changed = await changeOwnField(t.db, actor, id, { revision, options: given }, RULES);
      expect(changed).toMatchObject({ ok: true });
      expect(await set(id, sales.id)).toEqual(refusal('own_choice_gone', id));
    }
    expect(await values()).toEqual([]);
  });

  it('for a field that is gone, or of another company, with all that came with it', async () => {
    const field = await madeField(t.db, actor);
    const stranger = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
    const theirs = await madeField(t.db, stranger);
    const outcome = await save({
      displayName: 'New name',
      ownFields: [
        { id: field.id, value: 'a' },
        { id: theirs.id, value: 'b' },
      ],
    });
    expect(outcome).toEqual(refusal('own_field_gone', theirs.id));
    expect(await values()).toEqual([]);
    expect((await personRow(t.db, person)).displayName).toBeNull();
    expect(await save({ ownFields: [{ id: theirs.id, value: 'a' }] }, person, stranger)).toEqual({
      ok: false,
      refused: 'not_found',
    });
  });
});

describe('a unique field', () => {
  let field: OwnFieldRow;
  let other: string;
  beforeEach(async () => {
    field = await madeField(t.db, actor, { isUnique: true });
    other = await seedPerson(t.db, actor.organisationId);
    await set(field.id, 'A-17', other);
  });

  it('takes no value somebody has, whatever its letters, and names nobody', async () => {
    const outcome = await set(field.id, 'a-17');
    expect(outcome).toEqual(refusal('own_value_taken', field.id));
    expect(JSON.stringify(outcome)).not.toContain(other);
    expect(await set(field.id, 'a-17', other)).toMatchObject({ ok: true });
  });

  it('takes it once the other one has another, or it is no longer unique', async () => {
    await set(field.id, null, other);
    expect(await set(field.id, 'A-17')).toMatchObject({ ok: true });
    expect(await set(field.id, 'A-17', other)).toEqual(refusal('own_value_taken', field.id));
    const off = { revision: 0, isUnique: false } as const;
    expect(await changeOwnField(t.db, actor, field.id, off, RULES)).toMatchObject({ ok: true });
    expect(await set(field.id, 'A-17', other)).toMatchObject({ ok: true });
    const rows = await t.db
      .select({ isUnique: personFieldValues.isUnique })
      .from(personFieldValues)
      .where(eq(personFieldValues.fieldId, field.id));
    expect(rows).toEqual([{ isUnique: false }, { isUnique: false }]);
  });
});

describe('two admins at one person', () => {
  it('change different fields, and the second at the same one is told', async () => {
    const [one, two] = [await madeField(t.db, actor), await madeField(t.db, actor)];
    await set(one.id, 'first');
    const seen = [
      { id: one.id, value: null },
      { id: two.id, value: null },
    ];
    const change = (id: string, value: string) =>
      save({ ownFields: [{ id, value }], was: { ownFields: seen } });
    expect(await change(two.id, 'second')).toMatchObject({ ok: true });
    expect(await change(one.id, 'late')).toEqual(refusal('own_value_moved', one.id));
    // The same request again after a lost answer.
    expect(await change(two.id, 'second')).toMatchObject({ ok: true });
    expect(await values()).toEqual([
      { id: one.id, value: 'first' },
      { id: two.id, value: 'second' },
    ]);
  });

  it('the choice that was seen is the same one however its id is typed', async () => {
    const { id, options } = await lists();
    const [sales, it] = options;
    await set(id, sales.id);
    const was = { ownFields: [{ id, value: sales.id.toUpperCase() }] };
    expect(await save({ ownFields: [{ id, value: it.id }], was })).toMatchObject({ ok: true });
  });
});
