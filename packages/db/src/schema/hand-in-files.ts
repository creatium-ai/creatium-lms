import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { bytea } from './brand.js';
import { handIns } from './hand-ins.js';

export const HAND_IN_FILE_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
] as const;
export const HAND_IN_FILE_BYTES = 5 * 1024 ** 2;

/**
 * A file beside what someone hands in for an assignment. It goes with the attempt, and so with its
 * person. The id is made by the page, so a retry adds nothing.
 */
export const handInFiles = pgTable(
  'hand_in_files',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    attemptId: uuid('attempt_id').notNull(),
    /** The version it was handed in with, for good. Empty until then: only its learner sees it. */
    handInId: uuid('hand_in_id'),
    name: text('name').notNull(),
    contentType: text('content_type', { enum: HAND_IN_FILE_TYPES }).notNull(),
    bytes: bytea('bytes').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('hand_in_files_attempt_hand_in').on(t.attemptId, t.handInId),
    index('hand_in_files_organisation').on(t.organisationId),
    foreignKey({
      name: 'hand_in_files_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    // A file stays with the work of its own attempt.
    foreignKey({
      name: 'hand_in_files_hand_in_attempt_fk',
      columns: [t.handInId, t.attemptId],
      foreignColumns: [handIns.id, handIns.attemptId],
    }).onDelete('cascade'),
    check('hand_in_files_name_length', sql`char_length(${t.name}) between 1 and 255`),
    check(
      'hand_in_files_content_type_known',
      sql`${t.contentType} in (${sql.raw(HAND_IN_FILE_TYPES.map((type) => `'${type}'`).join(', '))})`,
    ),
    check(
      'hand_in_files_size',
      sql`octet_length(${t.bytes}) between 1 and ${sql.raw(String(HAND_IN_FILE_BYTES))}`,
    ),
  ],
);
