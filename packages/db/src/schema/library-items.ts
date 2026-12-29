import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { contentChecks, linkShownColumns, namedByItem } from './content-checks.js';
import { httpAddress } from './course-rules.js';
import { COMPLETION_RULES } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const LIBRARY_KINDS = [
  'link',
  'video',
  'coach',
  'roleplay',
  'page',
  'file',
  'lti',
  'scorm',
  'cmi5',
] as const;

/**
 * Something an author can add to any course of the organisation. Adding it copies it into the
 * course, so a change here never changes a course people are taking.
 */
export const libraryItems = pgTable(
  'library_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: LIBRARY_KINDS }).notNull(),
    title: text('title').notNull(),
    description: text('description'),
    /** Null for a page: that is written here. */
    contentUrl: text('content_url'),
    pageId: uuid('page_id'),
    /** Only a file has one: the PDF, Word file or slide deck. Several items can share it. */
    fileId: uuid('file_id'),
    durationSeconds: integer('duration_seconds'),
    completionRule: text('completion_rule', { enum: COMPLETION_RULES }).notNull(),
    completionPercent: integer('completion_percent'),
    launchTargetId: text('launch_target_id'),
    ltiToolId: uuid('lti_tool_id'),
    ltiParams: text('lti_params'),
    ...linkShownColumns(),
    /** A picture on another site, as for a course. The LMS never requests it itself. */
    thumbnailUrl: text('thumbnail_url'),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    /** Set while it is put away: it is no longer offered, and courses that have it keep it. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for the key that keeps a course's item in the organisation of what it was copied from.
    unique('library_items_id_organisation_id_unique').on(t.id, t.organisationId),
    unique('library_items_package_owner_unique').on(t.id, t.organisationId, t.kind),
    // The list's order. Postgres puts nulls first when descending.
    index('library_items_org_newest').on(
      t.organisationId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index('library_items_added_by').on(t.addedBy),
    check('library_items_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('library_items_description_length', sql`char_length(${t.description}) <= 500`),
    check(
      'library_items_kind_known',
      sql`${t.kind} in ('link', 'video', 'coach', 'roleplay', 'page', 'file', 'lti', 'scorm', 'cmi5')`,
    ),
    check('library_items_content_url_http', httpAddress(t.contentUrl)),
    check('library_items_thumbnail_url_http', httpAddress(t.thumbnailUrl)),
    check('library_items_duration_in_range', sql`${t.durationSeconds} between 1 and 86400`),
    ...namedByItem('library_items', t),
    ...contentChecks('library_items', t),
  ],
);
