import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const QUESTION_KINDS = ['single', 'multiple', 'true_false', 'text'] as const;

export interface QuestionOptionJson {
  id: string;
  text: string;
  right: boolean;
}

/** The question bank: what authors ask, kept once for every course of the organisation. */
export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: QUESTION_KINDS }).notNull(),
    text: text('text').notNull(),
    /** With which of them are right. Empty for a short text. */
    options: jsonb('options').$type<QuestionOptionJson[]>().notNull(),
    /** What counts as right for a short text. Empty for the other kinds. */
    accepted: jsonb('accepted').$type<string[]>().notNull(),
    explanation: text('explanation'),
    category: text('category'),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    /** Set while it is put away: it is no longer offered. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for keys that keep what names a question in its organisation.
    unique('questions_id_organisation_id_unique').on(t.id, t.organisationId),
    // The list's order. Postgres puts nulls first when descending.
    index('questions_org_newest').on(
      t.organisationId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index('questions_added_by').on(t.addedBy),
    check('questions_kind_known', sql`${t.kind} in ('single', 'multiple', 'true_false', 'text')`),
    check('questions_text_length', sql`char_length(${t.text}) between 1 and 500`),
    check('questions_explanation_length', sql`char_length(${t.explanation}) <= 1000`),
    check('questions_category_length', sql`char_length(${t.category}) between 1 and 60`),
    check('questions_options_count', sql`jsonb_array_length(${t.options}) <= 8`),
    check('questions_accepted_count', sql`jsonb_array_length(${t.accepted}) <= 10`),
  ],
);
