import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { ownFieldOptions, ownFields } from './own-fields.js';
import { users } from './people.js';

const PERSON = 'person';

type Columns = Record<
  | 'fieldId'
  | 'userId'
  | 'isUnique'
  | 'kind'
  | 'textValue'
  | 'numberValue'
  | 'dateValue'
  | 'optionId',
  AnyPgColumn
>;

const indexesOf = (t: Columns) => [
  index('person_field_values_user').on(t.userId),
  // For a page of people filtered or ordered by one field. Here from the start: built later, they
  // would stop every save of a value until they are done.
  index('person_field_values_text')
    .on(t.fieldId, sql`lower(${t.textValue})`, t.userId)
    .where(sql`${t.textValue} is not null`),
  index('person_field_values_number')
    .on(t.fieldId, t.numberValue, t.userId)
    .where(sql`${t.numberValue} is not null`),
  index('person_field_values_date')
    .on(t.fieldId, t.dateValue, t.userId)
    .where(sql`${t.dateValue} is not null`),
  index('person_field_values_option')
    .on(t.optionId)
    .where(sql`${t.optionId} is not null`),
  uniqueIndex('person_field_values_unique_text')
    .on(t.fieldId, sql`lower(${t.textValue})`)
    .where(sql`${t.isUnique}`),
];

const checksOf = (t: Columns) => [
  check('person_field_values_text_length', sql`char_length(${t.textValue}) between 1 and 200`),
  check('person_field_values_is_a_number', sql`${t.numberValue} <> 'NaN'`),
  check(
    'person_field_values_fits_kind',
    sql`num_nonnulls(${t.textValue}, ${t.numberValue}, ${t.dateValue}, ${t.optionId}) = 1
      and case ${t.kind} when 'text' then ${t.textValue} is not null
        when 'number' then ${t.numberValue} is not null
        when 'date' then ${t.dateValue} is not null
        else ${t.optionId} is not null end`,
  ),
];

/**
 * What a person has in a field of the company's own. No row: nothing. What it is about, its kind
 * and whether it is unique are part of the key to the field, so a row can never say otherwise.
 */
export const personFieldValues = pgTable(
  'person_field_values',
  {
    fieldId: uuid('field_id').notNull(),
    userId: uuid('user_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    about: text('about', { enum: [PERSON] })
      .notNull()
      .default(PERSON),
    kind: text('kind', { enum: ['text', 'number', 'date', 'choice'] }).notNull(),
    isUnique: boolean('is_unique').notNull(),
    textValue: text('text_value'),
    numberValue: numeric('number_value', { precision: 15, scale: 4, mode: 'number' }),
    dateValue: date('date_value'),
    optionId: uuid('option_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The field first, so counting or deleting what a field has does not read the rest.
    primaryKey({ name: 'person_field_values_pk', columns: [t.fieldId, t.userId] }),
    foreignKey({
      name: 'person_field_values_field_organisation_fk',
      columns: [t.fieldId, t.organisationId, t.about, t.kind, t.isUnique],
      foreignColumns: [
        ownFields.id,
        ownFields.organisationId,
        ownFields.about,
        ownFields.kind,
        ownFields.isUnique,
      ],
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      name: 'person_field_values_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    // No cascade: a choice cannot be deleted from under whoever has it.
    foreignKey({
      name: 'person_field_values_option_field_fk',
      columns: [t.optionId, t.fieldId, t.organisationId],
      foreignColumns: [ownFieldOptions.id, ownFieldOptions.fieldId, ownFieldOptions.organisationId],
    }),
    ...indexesOf(t),
    ...checksOf(t),
  ],
);
