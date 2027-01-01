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
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { contentChecks, linkShownColumns, namedByItem } from './content-checks.js';
import { groupChecks, groupColumns } from './lesson-groups.js';
import { fitsQuestions, questionSetColumn } from './question-set.js';
import { httpAddress } from './course-rules.js';
import { COMPLETION_RULES, courses, videos } from './courses.js';
import { libraryItems } from './library-items.js';
import { openingChecks, openingColumns } from './opening-columns.js';
import { organisations } from './organisations.js';

/** What an item can be. With `lti` it opens an outside tool, which reports to that item alone. */
export const ITEM_KINDS = [
  'link',
  'video',
  'coach',
  'roleplay',
  'scorm',
  'cmi5',
  'page',
  'file',
  'lti',
  'session',
  'questions',
  'collection',
] as const;

/** The same bounds as the API's shapes. A place is counted from 0, so it also holds the bound. */
export const MAX_COURSE_MODULES = 50;
export const MAX_MODULE_ITEMS = 100;
export const MAX_COURSE_ITEMS = 200;

const inPlace = (position: AnyPgColumn, count: number) =>
  sql`${position} between 0 and ${sql.raw(String(count - 1))}`;

/** As long as the API lets a text in the outline be. An empty one is none. */
const outlineText = (column: AnyPgColumn) => sql`char_length(${column}) between 1 and 1000`;

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** One part of a course: a skill or a topic. Its items are in `course_items`. */
export const courseModules = pgTable(
  'course_modules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').notNull(),
    title: text('title').notNull(),
    /** Its place in the course, from 0. Every save writes the places of the whole course. */
    position: integer('position').notNull(),
    /** Learners see neither it nor what is in it. */
    hidden: boolean('hidden').notNull().default(false),
    ...openingColumns(),
    /** Shown after its last lesson. It is no lesson: nothing counts it. */
    textBelow: text('text_below'),
    ...timestamps,
  },
  (t) => [
    // Target for the key that keeps an item in a module of its own course.
    unique('course_modules_id_course_id_unique').on(t.id, t.courseId),
    index('course_modules_course_position').on(t.courseId, t.position),
    foreignKey({
      name: 'course_modules_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    check('course_modules_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('course_modules_text_length', outlineText(t.textBelow)),
    check('course_modules_position_in_range', inPlace(t.position, MAX_COURSE_MODULES)),
    ...openingChecks('course_modules', t),
  ],
);

/** Where an item was copied from: the library of the same organisation. */
const copiedFrom = (t: Record<'libraryItemId' | 'courseId' | 'organisationId', AnyPgColumn>) => [
  // The migration sets only `library_item_id` to null: the organisation stays.
  foreignKey({
    name: 'course_items_library_item_organisation_fk',
    columns: [t.libraryItemId, t.organisationId],
    foreignColumns: [libraryItems.id, libraryItems.organisationId],
  }).onDelete('set null'),
  index('course_items_library_item')
    .on(t.libraryItemId, t.courseId)
    .where(sql`${t.libraryItemId} is not null`),
];

/** A lesson with several files. The sweep of files looks for them here, by the index. */
const moreFiles = (t: Record<'moreFileIds' | 'kind', AnyPgColumn>) => [
  index('course_items_more_files').using('gin', t.moreFileIds),
  check(
    'course_items_more_files_fit',
    sql`cardinality(${t.moreFileIds}) = 0
      or (${t.kind} = 'file' and cardinality(${t.moreFileIds}) <= 19)`,
  ),
];

/** The uploaded file an item plays. It belongs to the same organisation. */
const playedFile = (t: Record<'videoId' | 'kind' | 'organisationId', AnyPgColumn>) => [
  // Without a cascade: a file is kept while an item names it.
  foreignKey({
    name: 'course_items_video_organisation_fk',
    columns: [t.videoId, t.organisationId],
    foreignColumns: [videos.id, videos.organisationId],
  }),
  index('course_items_video')
    .on(t.videoId)
    .where(sql`${t.videoId} is not null`),
  check('course_items_video_fits_kind', sql`${t.videoId} is null or ${t.kind} = 'video'`),
];

/** One that was taken out is in no module. */
const takenOut = (t: Record<'removedAt' | 'moduleId', AnyPgColumn>) => [
  index('course_items_removed')
    .on(t.removedAt)
    .where(sql`${t.removedAt} is not null`),
  check('course_items_removed_leaves', sql`(${t.removedAt} is null) = (${t.moduleId} is not null)`),
];

/** Only a lesson of questions has those, and only a collection has a form, which is an object. */
const askedOfLearners = (t: Record<'collection' | 'kind' | 'questionSet', AnyPgColumn>) => [
  fitsQuestions(t),
  check(
    'course_items_collection_fits_kind',
    sql`(${t.collection} is not null) = (${t.kind} = 'collection')`,
  ),
  check(
    'course_items_collection_is_a_form',
    sql`jsonb_typeof(${t.collection}::jsonb -> 'fields') = 'array'`,
  ),
];

/**
 * One thing to do in a module, with the columns a course has for its own content. Its id stays the
 * same for as long as it is kept. One that people have started is not deleted: it leaves its
 * module, so what they did stays.
 */
export const courseItems = pgTable(
  'course_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').notNull(),
    /** Empty once it is removed. */
    moduleId: uuid('module_id'),
    optional: boolean('optional').notNull().default(false),
    /** Learners do not see it. `isShown` also looks at its module. */
    hidden: boolean('hidden').notNull().default(false),
    ...openingColumns(),
    kind: text('kind', { enum: ITEM_KINDS }).notNull(),
    title: text('title').notNull(),
    description: text('description'),
    /** Shown before it in the outline, and moves with it. It is no lesson: nothing counts it. */
    textAbove: text('text_above'),
    /** Its place in the module, from 0. */
    position: integer('position').notNull(),
    contentUrl: text('content_url'),
    /** Only a page has one: what is written in it. */
    pageId: uuid('page_id'),
    /** Only a file has one: the PDF, Word file or slide deck. Several items can share it. */
    fileId: uuid('file_id'),
    /** The files after the first, in order. `holdLessonFiles` sees that they are the company's. */
    moreFileIds: uuid('more_file_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    /** Only an uploaded video has one, in place of an address. Several items can share one file. */
    videoId: uuid('video_id'),
    /** Entered by the author, as for a video course; empty until it is known. */
    durationSeconds: integer('duration_seconds'),
    completionRule: text('completion_rule', { enum: COMPLETION_RULES }).notNull(),
    completionPercent: integer('completion_percent'),
    launchTargetId: text('launch_target_id'),
    /** Only a tool lesson has one: the tool its address belongs to. */
    ltiToolId: uuid('lti_tool_id'),
    ltiParams: text('lti_params'),
    questionSet: questionSetColumn(),
    /** Only a collection has one: its form and settings, as JSON the API wrote. */
    collection: text('collection'),
    ...groupColumns(),
    ...linkShownColumns(),
    /** Where its content was copied from. A later change there does not reach this item. */
    libraryItemId: uuid('library_item_id'),
    /** How much its score counts in the course grade next to the others. With 0 not at all. */
    gradeWeight: integer('grade_weight').notNull().default(1),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // Target for the keys that keep an attempt and a package in the item's organisation.
    unique('course_items_id_organisation_id_unique').on(t.id, t.organisationId),
    // One index for a course's items in order, and for both keys below when a parent goes.
    index('course_items_course_module_position').on(t.courseId, t.moduleId, t.position),
    foreignKey({
      name: 'course_items_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'course_items_module_course_fk',
      columns: [t.moduleId, t.courseId],
      foreignColumns: [courseModules.id, courseModules.courseId],
    }).onDelete('cascade'),
    ...copiedFrom(t),
    ...playedFile(t),
    ...moreFiles(t),
    check('course_items_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('course_items_description_length', sql`char_length(${t.description}) <= 500`),
    check('course_items_text_length', outlineText(t.textAbove)),
    check(
      'course_items_kind_known',
      sql`${t.kind} in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti', 'session', 'questions', 'collection')`,
    ),
    ...takenOut(t),
    check('course_items_position_in_range', inPlace(t.position, MAX_MODULE_ITEMS)),
    check('course_items_grade_weight_in_range', sql`${t.gradeWeight} between 0 and 100`),
    check('course_items_content_url_http', httpAddress(t.contentUrl)),
    check('course_items_duration_in_range', sql`${t.durationSeconds} between 1 and 86400`),
    ...openingChecks('course_items', t),
    ...namedByItem('course_items', t),
    ...contentChecks('course_items', t),
    ...askedOfLearners(t),
    ...groupChecks(t),
  ],
);
