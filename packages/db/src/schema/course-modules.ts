import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { contentChecks, linkShownColumns, namedByItem } from './content-checks.js';
import { httpAddress } from './course-rules.js';
import { COMPLETION_RULES, courses, videos } from './courses.js';
import { libraryItems } from './library-items.js';
import { organisations } from './organisations.js';
import { type PeerReviewJson } from './peer-review-json.js';
import { type PollJson } from './poll-json.js';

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
  'assignment',
  'poll',
] as const;

/** The same bounds as the API's shapes. A place is counted from 0, so it also holds the bound. */
export const MAX_COURSE_MODULES = 50;
export const MAX_MODULE_ITEMS = 100;
export const MAX_COURSE_ITEMS = 200;

const lastPlace = (count: number) => sql.raw(String(count - 1));

/** The longest a lesson can stay closed after someone starts the course. */
export const MAX_OPENS_AFTER_DAYS = 730;

/** When learners can open it: at one moment, so many days after they were enrolled, or always. */
const openingColumns = () => ({
  opensAt: timestamp('opens_at', { withTimezone: true }),
  opensAfterDays: integer('opens_after_days'),
});

const openingChecks = (table: string, t: Record<'opensAt' | 'opensAfterDays', AnyPgColumn>) => [
  check(
    `${table}_opens_after_days_in_range`,
    sql`${t.opensAfterDays} between 0 and ${sql.raw(String(MAX_OPENS_AFTER_DAYS))}`,
  ),
  check(`${table}_opens_one_way`, sql`${t.opensAt} is null or ${t.opensAfterDays} is null`),
];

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
    check(
      'course_modules_position_in_range',
      sql`${t.position} between 0 and ${lastPlace(MAX_COURSE_MODULES)}`,
    ),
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

/** What only an assignment has, and what only a poll has. */
const ownKindChecks = (
  t: Record<'kind' | 'instructions' | 'handInWays' | 'peerReview' | 'poll', AnyPgColumn>,
) => [
  check('course_items_poll_fits_kind', sql`(${t.poll} is not null) = (${t.kind} = 'poll')`),
  check(
    'course_items_peer_review_fits_kind',
    sql`${t.peerReview} is null or ${t.kind} = 'assignment'`,
  ),
  check(
    'course_items_assignment_fits_kind',
    sql`(${t.instructions} is not null) = (${t.kind} = 'assignment')
      and (${t.handInWays} is not null) = (${t.kind} = 'assignment')`,
  ),
  check('course_items_instructions_length', sql`char_length(${t.instructions}) between 1 and 5000`),
  check(
    'course_items_hand_in_ways_known',
    sql`${t.handInWays} ~ '^(text|link|file)(,(text|link|file)){0,2}$'`,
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
    /** Its place in the module, from 0. */
    position: integer('position').notNull(),
    contentUrl: text('content_url'),
    /** Only a page has one: what is written in it. */
    pageId: uuid('page_id'),
    /** Only a file has one: the PDF, Word file or slide deck. Several items can share it. */
    fileId: uuid('file_id'),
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
    /** Only an assignment has them: what to do, and what learners can hand in, as `text,link`. */
    instructions: text('instructions'),
    handInWays: text('hand_in_ways'),
    /** Only an assignment that other learners review has it. */
    peerReview: jsonb('peer_review').$type<PeerReviewJson>(),
    /** Only a poll has one: what it asks. What people answered is in `poll_answers`. */
    poll: jsonb('poll').$type<PollJson>(),
    ...linkShownColumns(),
    /** Where its content was copied from. A later change there does not reach this item. */
    libraryItemId: uuid('library_item_id'),
    /** How much its score counts in the course grade next to the others. With 0 not at all. */
    gradeWeight: integer('grade_weight').notNull().default(1),
    /** One of the course's `grade_categories`. One that is not there any more is as none. */
    gradeCategoryId: uuid('grade_category_id'),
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
    check('course_items_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('course_items_description_length', sql`char_length(${t.description}) <= 500`),
    check(
      'course_items_kind_known',
      sql`${t.kind} in ('link', 'video', 'coach', 'roleplay', 'scorm', 'cmi5', 'page', 'file', 'lti', 'assignment', 'poll')`,
    ),
    index('course_items_removed')
      .on(t.removedAt)
      .where(sql`${t.removedAt} is not null`),
    check(
      'course_items_removed_leaves',
      sql`(${t.removedAt} is null) = (${t.moduleId} is not null)`,
    ),
    check(
      'course_items_position_in_range',
      sql`${t.position} between 0 and ${lastPlace(MAX_MODULE_ITEMS)}`,
    ),
    check('course_items_grade_weight_in_range', sql`${t.gradeWeight} between 0 and 100`),
    check('course_items_content_url_http', httpAddress(t.contentUrl)),
    check('course_items_duration_in_range', sql`${t.durationSeconds} between 1 and 86400`),
    ...openingChecks('course_items', t),
    ...namedByItem('course_items', t),
    ...contentChecks('course_items', t),
    ...ownKindChecks(t),
  ],
);
