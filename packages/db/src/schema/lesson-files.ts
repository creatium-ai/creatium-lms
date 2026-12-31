import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

/** The same as the API's shapes. */
export const LESSON_FILE_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;

/** `storing`: its bytes are still coming in or being checked. `deleting`: the sweep has it. */
export const LESSON_FILE_STATES = ['storing', 'ready', 'deleting'] as const;

/**
 * A PDF, Word file or slide deck that someone uploaded as a lesson. Items of courses and of the
 * library name it, and several can share one. One that nothing names is swept later.
 */
export const lessonFiles = pgTable(
  'lesson_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    state: text('state', { enum: LESSON_FILE_STATES }).notNull().default('storing'),
    fileName: text('file_name').notNull(),
    byteSize: bigint('byte_size', { mode: 'number' }).notNull(),
    /** Learned from the file's bytes, never from its name or the uploader. */
    contentType: text('content_type', { enum: LESSON_FILE_TYPES }),
    storageKey: text('storage_key').notNull().unique(),
    /** A retry names this upload only while its row exists. Storage always gets a fresh id. */
    uploadAttemptId: uuid('upload_attempt_id').unique(),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    /**
     * Since when nothing is known to want it: a sweep found that nothing names it, or storage did
     * not say whether it kept the upload. The clean-up waits a day from then. Saving a lesson
     * with the file forgets it.
     */
    unusedSince: timestamp('unused_since', { withTimezone: true }),
    /** When a course that had it was deleted for good. No lesson takes it from then on. */
    courseGoneAt: timestamp('course_gone_at', { withTimezone: true }),
  },
  (t) => [
    // Target for the keys that keep an item and its file in one organisation.
    unique('lesson_files_id_organisation_id_unique').on(t.id, t.organisationId),
    index('lesson_files_organisation').on(t.organisationId),
    index('lesson_files_state_created').on(t.state, t.createdAt),
    check('lesson_files_state_known', sql`${t.state} in ('storing', 'ready', 'deleting')`),
    check(
      'lesson_files_type_known',
      sql`${t.contentType} in ('application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation')`,
    ),
    check('lesson_files_file_name_length', sql`char_length(${t.fileName}) between 1 and 255`),
    // The clean-up removes what is at this place, so it can only be the file's own.
    check(
      'lesson_files_storage_key_own',
      sql`${t.storageKey} = 'lesson-files/' || ${t.organisationId}::text || '/' || ${t.id}::text`,
    ),
    check('lesson_files_byte_size_positive', sql`${t.byteSize} >= 1`),
    check(
      'lesson_files_ready_is_known',
      sql`${t.state} <> 'ready' or (${t.contentType} is not null and ${t.readyAt} is not null)`,
    ),
  ],
);
