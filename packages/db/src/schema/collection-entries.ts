import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { organisations } from './organisations.js';

/** One filled-in field, with the name it had: so it can be read once the field is gone. */
export interface EntryAnswer {
  fieldId: string;
  label: string;
  value: string;
}

/**
 * What one person added to a collection. It hangs on their attempt at the lesson, so it goes when
 * they are deleted, and a renewal counts only what came after it. The id is made by the page, so a
 * retry adds nothing.
 */
export const collectionEntries = pgTable(
  'collection_entries',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    answers: jsonb('answers').$type<EntryAnswer[]>().notNull(),
    /** Empty while it waits: only its writer and those who manage courses see it. */
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    /**
     * Written while the form said that only its writer and those who run courses see it. That
     * stays so, whatever the form says later.
     */
    onlyAuthors: boolean('only_authors').notNull().default(false),
    /**
     * Written while no other group was to read it. That stays so too: of the others, only who shares
     * a group of `ownGroupSetId` with its writer reads it.
     */
    ownGroup: boolean('own_group').notNull().default(false),
    /**
     * No foreign key, so nothing empties it: in a set that is gone nobody shares a group. Empty for
     * a set that was gone already, and then only its writer and those who see progress read it.
     */
    ownGroupSetId: uuid('own_group_set_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** To the millisecond, as a page that changes it says which one it saw. */
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index('collection_entries_attempt').on(t.attemptId, t.createdAt),
    foreignKey({
      name: 'collection_entries_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('collection_entries_own_group_of_set', sql`${t.ownGroupSetId} is null or ${t.ownGroup}`),
    check('collection_entries_answers_are_a_list', sql`jsonb_typeof(${t.answers}) = 'array'`),
  ],
);
