import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { updatePerson } from '../../people/edit.js';
import { type PeopleActor } from '../../people/types.js';
import { ownFieldOptions, personFieldValues } from '../../schema.js';
import { eq } from 'drizzle-orm';
import { changeOwnField } from '../change.js';
import { deleteOwnField } from '../delete.js';
import { listOwnFields } from '../read.js';
import { type OwnFieldRow } from '../types.js';
import { madeField, RULES } from './seeds.js';

let t: OpenTestDb;
let actor: PeopleActor;
let field: OwnFieldRow;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** Three people: two in Sales, one in IT, and nobody in HR. */
beforeEach(async () => {
  actor = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
  field = await madeField(t.db, actor, {
    name: 'Cost center',
    kind: 'choice',
    options: ['Sales', 'IT', 'HR'],
  });
  const [sales, it] = field.options;
  for (const { id: value } of [sales, sales, it]) {
    const person = await seedPerson(t.db, actor.organisationId);
    const ownFields = [{ id: field.id, value }];
    await updatePerson(t.db, actor, policy('people'), person, { ownFields });
  }
});

const rows = () =>
  t.db.select().from(personFieldValues).where(eq(personFieldValues.fieldId, field.id));

it('a field that people have is not deleted, and says how many they are', async () => {
  const inUse = [{ name: 'Cost center', people: 3 }];
  expect(await deleteOwnField(t.db, actor, field.id, 0)).toEqual({
    ok: false,
    refused: 'in_use',
    inUse,
  });
  expect(await rows()).toHaveLength(3);
  expect((await listOwnFields(t.db, actor.organisationId, 'person')).fields).toEqual([field]);
});

describe('a choice that people have', () => {
  const change = (options: { id?: string; name: string }[]) =>
    changeOwnField(t.db, actor, field.id, { revision: 0, options }, RULES);

  it('stays on the list, and says how many have it', async () => {
    const [, , hr] = field.options;
    const inUse = [
      { name: 'Sales', people: 2 },
      { name: 'IT', people: 1 },
    ];
    expect(await change([hr])).toEqual({ ok: false, refused: 'option_in_use', inUse });
    expect(await rows()).toHaveLength(3);
    expect(await auditAbout(t.db, field.id)).toHaveLength(1);
  });

  it('can be renamed for all of them, and one that nobody has can go', async () => {
    const [sales, it] = field.options;
    const outcome = await change([{ ...sales, name: 'Field sales' }, it]);
    expect(outcome).toMatchObject({ ok: true, field: { options: [{ name: 'Field sales' }, it] } });
    expect(await rows()).toHaveLength(3);
  });

  it('is kept by the database itself', async () => {
    const [sales] = field.options;
    const deletion = t.db.delete(ownFieldOptions).where(eq(ownFieldOptions.id, sales.id));
    expect(await sqlStateOf(deletion)).toBe('23503');
  });
});
