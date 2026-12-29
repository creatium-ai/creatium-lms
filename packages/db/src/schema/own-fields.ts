import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

const CHOICE = 'choice';

/** What a company wants to know besides what the LMS keeps itself, such as an employee number. */
export const ownFields = pgTable(
  'own_fields',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    about: text('about', { enum: ['person', 'course'] }).notNull(),
    name: text('name').notNull(),
    /** Never changes: a value is stored by its kind. */
    kind: text('kind', { enum: ['text', 'number', 'date', CHOICE] }).notNull(),
    position: integer('position').notNull(),
    isUnique: boolean('is_unique').notNull().default(false),
    /** Whether those who may read people but not change them see it. */
    managersSee: boolean('managers_see').notNull().default(false),
    /** One more after each change: a save from an older one is refused. */
    revision: integer('revision').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for keys that tie a row to a field of its own company and of the right kind.
    unique('own_fields_id_organisation_id_kind_unique').on(t.id, t.organisationId, t.kind),
    // The same for a value, which also has to be about the same and just as unique.
    unique('own_fields_value_target').on(t.id, t.organisationId, t.about, t.kind, t.isUnique),
    uniqueIndex('own_fields_org_about_lower_name').on(
      t.organisationId,
      t.about,
      sql`lower(${t.name})`,
    ),
    check('own_fields_about_known', sql`${t.about} in ('person', 'course')`),
    check('own_fields_kind_known', sql`${t.kind} in ('text', 'number', 'date', 'choice')`),
    check('own_fields_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check('own_fields_position_from_zero', sql`${t.position} >= 0`),
    check('own_fields_only_text_is_unique', sql`not ${t.isUnique} or ${t.kind} = 'text'`),
  ],
);

/** What one can choose in a field that is a list. A value points here, so a new name is one row. */
export const ownFieldOptions = pgTable(
  'own_field_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    fieldId: uuid('field_id').notNull(),
    /** Always `choice`. It is in the key, so no other kind of field can have choices. */
    fieldKind: text('field_kind', { enum: [CHOICE] })
      .notNull()
      .default(CHOICE),
    name: text('name').notNull(),
    position: integer('position').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'own_field_options_field_organisation_fk',
      columns: [t.fieldId, t.organisationId, t.fieldKind],
      foreignColumns: [ownFields.id, ownFields.organisationId, ownFields.kind],
    }).onDelete('cascade'),
    // Target for keys that tie a value to a choice of its own field and company.
    unique('own_field_options_id_field_id_organisation_id_unique').on(
      t.id,
      t.fieldId,
      t.organisationId,
    ),
    uniqueIndex('own_field_options_field_lower_name').on(t.fieldId, sql`lower(${t.name})`),
    index('own_field_options_organisation').on(t.organisationId),
    check('own_field_options_only_of_a_list', sql`${t.fieldKind} = 'choice'`),
    check('own_field_options_name_length', sql`char_length(${t.name}) between 1 and 100`),
    check('own_field_options_position_from_zero', sql`${t.position} >= 0`),
  ],
);
