import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { updatePerson } from '../../people/edit.js';
import { type PeopleActor } from '../../people/types.js';
import { changeOwnField } from '../change.js';
import { deleteOwnField } from '../delete.js';
import { listOwnFields } from '../read.js';
import { ownValuesOf } from '../values-read.js';
import { madeField, RULES } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a value and its field at one moment', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let one: PeopleActor;
  let two: PeopleActor;
  let person: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'own_values');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());
  beforeEach(async () => {
    const org = await seedOrganisation(db);
    [one, two] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
    person = await seedPerson(db, org);
  });

  const give = (on: TestDb, id: string, value: string, who = person, by = one) =>
    updatePerson(on, by, policy('people'), who, { ownFields: [{ id, value }] });
  const values = () => ownValuesOf(db, one.organisationId, person, 'all');

  it('a deletion waits for a value that is being saved, and then counts it', async () => {
    const { id, name } = await madeField(db, one);
    const deletion = await whileChanging(
      pg,
      (other) => give(partOf(other), id, 'a'),
      () => deleteOwnField(db, two, id, { revision: 0 }),
    );
    const inUse = [{ name, people: 1 }];
    expect(deletion).toMatchObject({ ok: false, refused: 'in_use', lost: { people: 1, inUse } });
    expect(await values()).toEqual([{ id, value: 'a' }]);
  });

  it('a value that waits for the deletion is told that the field is gone', async () => {
    const { id } = await madeField(db, one);
    const saved = await whileChanging(
      pg,
      (other) => deleteOwnField(partOf(other), two, id, { revision: 0 }),
      () => give(db, id, 'a'),
    );
    expect(saved).toEqual({ ok: false, refused: 'own_field_gone', ownFields: [id] });
  });

  it('a choice that somebody is being given stays on the list', async () => {
    const { id, options } = await madeField(db, one, { kind: 'choice', options: ['A', 'B'] });
    const change = await whileChanging(
      pg,
      (other) => give(partOf(other), id, options[0].id),
      () => changeOwnField(db, two, id, { revision: 0, options: [options[1]] }, RULES),
    );
    const inUse = [{ name: 'A', people: 1 }];
    expect(change).toMatchObject({ ok: false, refused: 'option_in_use', lost: { inUse } });
    expect((await listOwnFields(db, one.organisationId, 'person')).fields).toMatchObject([
      { options },
    ]);
    expect(await values()).toEqual([{ id, value: options[0].id }]);
  });

  it('of two people who are given one text, the first has it', async () => {
    const { id } = await madeField(db, one, { isUnique: true });
    const other = await seedPerson(db, one.organisationId);
    // By two admins: one admin's second save waits for the first, and then sees the text itself.
    const second = await whileChanging(
      pg,
      (tx) => give(partOf(tx), id, 'A-17'),
      () => give(db, id, 'a-17', other, two),
    );
    // No field is named: only the database noticed.
    expect(second).toEqual({ ok: false, refused: 'own_value_taken', ownFields: [] });
    expect(await ownValuesOf(db, one.organisationId, other, 'all')).toEqual([]);
    expect(await values()).toEqual([{ id, value: 'A-17' }]);
  });
});
