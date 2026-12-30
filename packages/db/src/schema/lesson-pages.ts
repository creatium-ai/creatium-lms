import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { bytea, PICTURE_BYTES, PICTURE_CONTENT_TYPES } from './brand.js';
import { wordsOfPage } from '../lesson-search/page-words.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

/** What Postgres makes of a text to search it. It is compared there, and read nowhere. */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/** In bytes. The API's bound is in characters, and one can take four of them. */
export const MAX_STORED_PAGE = 1_000_000;

/** The parts of a page. The API checks each of them before it is written. */
export interface StoredPageDoc {
  type: 'doc';
  content: unknown[];
}

/**
 * What someone wrote as a lesson. An item of a course or of the library names it, and no two items
 * share one. One that nothing names is still being written, or was replaced: it is swept later.
 */
export const lessonPages = pgTable(
  'lesson_pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    doc: jsonb('doc').$type<StoredPageDoc>().notNull(),
    /** The pictures in `doc`, so who may see one is told without reading the page. */
    pictureIds: uuid('picture_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** The words in `doc`. Postgres writes them itself, whoever writes the page. */
    words: tsvector('words').generatedAlwaysAs((): SQL => wordsOfPage(lessonPages.doc)),
    revision: integer('revision').notNull().default(1),
    /** When its lesson was deleted for good, with its course or before it: it is not found since. */
    courseGoneAt: timestamp('course_gone_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Target for the keys that keep an item and its page in one organisation.
    unique('lesson_pages_id_organisation_id_unique').on(t.id, t.organisationId),
    index('lesson_pages_organisation').on(t.organisationId),
    check(
      'lesson_pages_doc_size',
      sql`jsonb_typeof(${t.doc}) = 'object'
        and octet_length(${t.doc}::text) <= ${sql.raw(String(MAX_STORED_PAGE))}`,
    ),
  ],
);

/** Until a version is kept, only its writer and first save are here. The page holds the words. */
export const lessonPageVersions = pgTable(
  'lesson_page_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    pageId: uuid('page_id').notNull(),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    writtenAt: timestamp('written_at', { withTimezone: true }).notNull().defaultNow(),
    keptAt: timestamp('kept_at', { withTimezone: true }),
    doc: jsonb('doc').$type<StoredPageDoc>(),
    pictureIds: uuid('picture_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
  },
  (t) => [
    foreignKey({
      name: 'lesson_page_versions_page_fk',
      columns: [t.pageId, t.organisationId],
      foreignColumns: [lessonPages.id, lessonPages.organisationId],
    }).onDelete('cascade'),
    uniqueIndex('lesson_page_versions_current')
      .on(t.pageId)
      .where(sql`${t.keptAt} is null`),
    index('lesson_page_versions_page').on(t.pageId, t.writtenAt, t.id),
    index('lesson_page_versions_organisation')
      .on(t.organisationId)
      .where(sql`${t.keptAt} is not null`),
    index('lesson_page_versions_author').on(t.authorId),
    check('lesson_page_versions_kept', sql`(${t.keptAt} is null) = (${t.doc} is null)`),
    check(
      'lesson_page_versions_size',
      sql`jsonb_typeof(${t.doc}) = 'object'
        and octet_length(${t.doc}::text) <= ${sql.raw(String(MAX_STORED_PAGE))}`,
    ),
  ],
);

/** A picture in a page. It belongs to the organisation, so a copied page shows the same one. */
export const lessonPictures = pgTable(
  'lesson_pictures',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    contentType: text('content_type', { enum: PICTURE_CONTENT_TYPES }).notNull(),
    bytes: bytea('bytes').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('lesson_pictures_organisation').on(t.organisationId),
    check(
      'lesson_pictures_content_type_known',
      sql`${t.contentType} in ('image/webp', 'image/jpeg', 'image/png')`,
    ),
    check(
      'lesson_pictures_size',
      sql`octet_length(${t.bytes}) between 1 and ${sql.raw(String(PICTURE_BYTES))}`,
    ),
  ],
);
