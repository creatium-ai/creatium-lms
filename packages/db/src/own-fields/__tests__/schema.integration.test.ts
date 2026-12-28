import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  constraintOf,
  openTestDb,
  seedOrganisation,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { ownFieldOptions, ownFields } from '../../schema.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

type NewField = typeof ownFields.$inferInsert;
const add = (more: Partial<NewField>) =>
  t.db
    .insert(ownFields)
    .values({
      organisationId: org,
      about: 'person',
      name: crypto.randomUUID(),
      kind: 'text',
      position: 0,
      ...more,
    })
    .returning();
const refusedBy = (more: object) => constraintOf(add(more as Partial<NewField>));
const option = (more: object) =>
  t.db.insert(ownFieldOptions).values({
    ...{ organisationId: org, fieldId: '', name: 'A', position: 0 },
    ...more,
  });

describe('the database itself', () => {
  it.each([
    ['own_fields_about_known', { about: 'team' }],
    ['own_fields_kind_known', { kind: 'link' }],
    ['own_fields_name_length', { name: 'x'.repeat(61) }],
    ['own_fields_name_length', { name: '' }],
    ['own_fields_only_text_is_unique', { kind: 'number', isUnique: true }],
    ['own_fields_position_from_zero', { position: -1 }],
  ])('refuses a field by %s', async (constraint, more) => {
    expect(await refusedBy({ kind: 'text', isUnique: true })).toBeUndefined();
    expect(await refusedBy(more)).toBe(constraint);
  });

  it('has one name once in a company for people, and again for courses', async () => {
    await add({ name: 'Cost center' });
    expect(await refusedBy({ name: 'cost CENTER' })).toBe('own_fields_org_about_lower_name');
    expect(await refusedBy({ name: 'Cost center', about: 'course' })).toBeUndefined();
    const other = await seedOrganisation(t.db);
    expect(await refusedBy({ name: 'Cost center', organisationId: other })).toBeUndefined();
  });

  it('gives choices to a list of the same company only', async () => {
    const [list] = await add({ kind: 'choice' });
    const [text] = await add({});
    const [theirs] = await add({ kind: 'choice', organisationId: await seedOrganisation(t.db) });
    const FIELD = 'own_field_options_field_organisation_fk';
    expect(await constraintOf(option({ fieldId: list.id }))).toBeUndefined();
    expect(await constraintOf(option({ fieldId: text.id }))).toBe(FIELD);
    expect(await constraintOf(option({ fieldId: theirs.id }))).toBe(FIELD);
    expect(await constraintOf(option({ fieldId: text.id, fieldKind: 'text' }))).toBe(
      'own_field_options_only_of_a_list',
    );
    expect(await constraintOf(option({ fieldId: list.id, name: 'a' }))).toBe(
      'own_field_options_field_lower_name',
    );
  });

  it('removes them with the company', async () => {
    const gone = await seedOrganisation(t.db);
    const [list] = await add({ kind: 'choice', organisationId: gone });
    await option({ organisationId: gone, fieldId: list.id });
    await t.db.execute(sql`delete from organisations where id = ${gone}`);
    const { rows } = await t.db.execute(sql`
      select (select count(*) from own_fields where organisation_id = ${gone})
        + (select count(*) from own_field_options where organisation_id = ${gone}) as left`);
    expect(rows).toEqual([{ left: 0 }]);
  });
});
