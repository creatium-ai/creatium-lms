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
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });
const cascade = 'cascade';
const company = () =>
  uuid('organisation_id')
    .notNull()
    .references(() => organisations.id, { onDelete: cascade });
/** `version` is one more after each change: a save from an older one is refused. */
const aSwitch = { enabled: boolean('enabled').notNull(), version: integer('version').notNull() };

/** Whether a company has Community. No row: it is off. */
export const communitySettings = pgTable('community_settings', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: cascade }),
  ...aSwitch,
});

/** Whether one course has its own space. No row: it has one as soon as the company has Community. */
export const communityCourses = pgTable(
  'community_courses',
  { courseId: uuid('course_id').primaryKey(), organisationId: company(), ...aSwitch },
  (t) => [
    foreignKey({
      name: 'community_courses_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete(cascade),
    index('community_courses_of_company').on(t.organisationId),
  ],
);

/**
 * A post, or a reply to one. Deleting it empties it: the row stays, so the limits still count it.
 * Whatever is deleted is in no list, no search and no file.
 */
export const communityPosts = pgTable(
  'community_posts',
  {
    /** Made by the writer, so sending again after a lost answer adds nothing. */
    id: uuid('id').primaryKey(),
    organisationId: company(),
    /** The space it is in. Null: the one of the whole company. A reply has the one of its post. */
    courseId: uuid('course_id'),
    /** The post a reply belongs to. */
    parentId: uuid('parent_id'),
    /** Null once the person is gone. What they wrote stays, without their name. */
    authorId: uuid('author_id'),
    /** Only a post has one. */
    title: text('title'),
    body: text('body'),
    /** One more at every edit, so a change made on an older text is noticed. */
    version: integer('version').notNull().default(1),
    createdAt: at('created_at').notNull().defaultNow(),
    editedAt: at('edited_at'),
    deletedAt: at('deleted_at'),
    /** Set while nobody can reply. */
    closedAt: at('closed_at'),
    pinnedAt: at('pinned_at'),
    /** When the post or its newest reply was written. */
    lastActivityAt: at('last_activity_at').notNull().defaultNow(),
  },
  (t) => [
    unique('community_posts_company').on(t.id, t.organisationId),
    foreignKey({
      name: 'community_posts_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'community_posts_parent',
      columns: [t.parentId, t.organisationId],
      foreignColumns: [t.id, t.organisationId],
    }).onDelete(cascade),
    // The migration sets only the first column to null: the company stays.
    foreignKey({
      name: 'community_posts_author',
      columns: [t.authorId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('set null'),
    index('community_posts_list')
      .on(t.organisationId, t.courseId, t.lastActivityAt, t.id)
      .where(sql`${t.parentId} is null and ${t.deletedAt} is null`),
    index('community_posts_replies').on(t.parentId, t.createdAt, t.id),
    index('community_posts_author').on(t.authorId, t.createdAt),
    index('community_posts_course').on(t.courseId),
    check('community_posts_title_length', sql`char_length(${t.title}) between 1 and 120`),
    check('community_posts_body_length', sql`char_length(${t.body}) between 1 and 5000`),
    check('community_posts_version', sql`${t.version} >= 1`),
    check('community_posts_deleted', sql`(${t.deletedAt} is null) = (${t.body} is not null)`),
    check(
      'community_posts_kind',
      sql`(${t.title} is not null) = (${t.parentId} is null and ${t.deletedAt} is null)
        and (${t.parentId} is null or (${t.closedAt} is null and ${t.pinnedAt} is null))`,
    ),
  ],
);

/**
 * Somebody who told the admins about a post or a reply. What a writer deletes while it is reported
 * is kept here and nowhere else, one copy for each report: it is gone with the last report, and with
 * its writer. Only the list of reports reads it.
 */
export const communityReports = pgTable(
  'community_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    postId: uuid('post_id').notNull(),
    reporterId: uuid('reporter_id').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    /** Set once the post or the reply is deleted. The title only for a post. */
    keptTitle: text('kept_title'),
    keptBody: text('kept_body'),
    keptAuthorId: uuid('kept_author_id'),
    /** A reply that somebody else deleted, with their post. */
    keptWithPost: boolean('kept_with_post'),
  },
  (t) => [
    unique('community_reports_once').on(t.postId, t.reporterId),
    foreignKey({
      name: 'community_reports_post',
      columns: [t.postId, t.organisationId],
      foreignColumns: [communityPosts.id, communityPosts.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'community_reports_reporter',
      columns: [t.reporterId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'community_reports_kept_author',
      columns: [t.keptAuthorId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('community_reports_of_reporter').on(t.reporterId, t.createdAt),
    index('community_reports_of_writer').on(t.keptAuthorId),
    index('community_reports_of_company').on(t.organisationId),
    check(
      'community_reports_kept',
      sql`(${t.keptBody} is null) = (${t.keptWithPost} is null)
        and (${t.keptBody} is not null or (${t.keptTitle} is null and ${t.keptAuthorId} is null))`,
    ),
  ],
);
