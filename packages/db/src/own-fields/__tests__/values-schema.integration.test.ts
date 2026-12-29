import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  constraintOf,
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { ownFieldOptions, ownFields, personFieldValues } from '../../schema.js';

let t: OpenTestDb;
let org: string;
let person: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  person = await seedPerson(t.db, org);
});
afterAll(() => t.close());

type NewField = typeof ownFields.$inferInsert;
type NewValue = typeof personFieldValues.$inferInsert;

async function field(more: Partial<NewField> = {}): Promise<string> {
  const given = { about: 'person', kind: 'text', position: 0 } as const;
  const [row] = await t.db
    .insert(ownFields)
    .values({ organisationId: org, name: crypto.randomUUID(), ...given, ...more })
    .returning();
  return row.id;
}
const refusedBy = (fieldId: string, more: Partial<NewValue>) =>
  constraintOf(
    t.db.insert(personFieldValues).values({
      ...{ fieldId, userId: person, organisationId: org, kind: 'text', isUnique: false },
      ...more,
    }),
  );
const FIELD = 'person_field_values_field_organisation_fk';
const FITS = 'person_field_values_fits_kind';

describe('the database itself', () => {
  it('takes a value of the right kind only', async () => {
    expect(await refusedBy(await field(), { textValue: 'a' })).toBeUndefined();
    expect(await refusedBy(await field(), { kind: 'number', numberValue: 1 })).toBe(FIELD);
    expect(await refusedBy(await field(), { numberValue: 1 })).toBe(FITS);
    expect(await refusedBy(await field(), { textValue: 'a', numberValue: 1 })).toBe(FITS);
    expect(await refusedBy(await field(), {})).toBe(FITS);
    expect(await refusedBy(await field(), { textValue: 'x'.repeat(201) })).toBe(
      'person_field_values_text_length',
    );
  });

  it('never ties a person of one company to a field of another', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await field({ organisationId: other });
    const stranger = await seedPerson(t.db, other);
    expect(await refusedBy(theirs, { textValue: 'a' })).toBe(FIELD);
    const PERSON = 'person_field_values_user_organisation_fk';
    expect(await refusedBy(await field(), { userId: stranger, textValue: 'a' })).toBe(PERSON);
  });

  it('takes no field about courses, and no choice of another field', async () => {
    expect(await refusedBy(await field({ about: 'course' }), { textValue: 'a' })).toBe(FIELD);
    const lists = [await field({ kind: 'choice' }), await field({ kind: 'choice' })];
    const [option] = await t.db
      .insert(ownFieldOptions)
      .values({ organisationId: org, fieldId: lists[0], name: 'A', position: 0 })
      .returning();
    const value = { kind: 'choice', optionId: option.id } as const;
    expect(await refusedBy(lists[1], value)).toBe('person_field_values_option_field_fk');
    expect(await refusedBy(lists[0], value)).toBeUndefined();
  });

  it('has a unique text once, and only when the field says so', async () => {
    const id = await field({ isUnique: true });
    const second = await seedPerson(t.db, org);
    expect(await refusedBy(id, { textValue: 'a', isUnique: false })).toBe(FIELD);
    expect(await refusedBy(id, { textValue: 'a', isUnique: true })).toBeUndefined();
    expect(await refusedBy(id, { userId: second, textValue: 'A', isUnique: true })).toBe(
      'person_field_values_unique_text',
    );
  });
});
