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
import { courses } from './courses.js';
import { learningPaths } from './learning-paths.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

const cascade = 'cascade';
const at = (name: string) => timestamp(name, { withTimezone: true });

/** The plain shapes a badge can have. It is drawn in the colors of the company. */
export const BADGE_SHAPES = ['round', 'shield', 'hexagon', 'star'] as const;
export type BadgeShape = (typeof BADGE_SHAPES)[number];

/** What a company gives people for something they finished or did. Never for a skill level. */
export const badges = pgTable(
  'badges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: cascade }),
    name: text('name').notNull(),
    /** What somebody did to have it. */
    about: text('about').notNull(),
    shape: text('shape', { enum: BADGE_SHAPES }).notNull(),
    /** Off: nobody gets it any more. Whoever has it keeps it. */
    active: boolean('active').notNull().default(true),
    /** One more after each change: a save from an older one is refused. */
    revision: integer('revision').notNull().default(0),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for the keys that tie a goal and an award to a badge of their own company.
    unique('badges_company').on(t.id, t.organisationId),
    index('badges_list').on(t.organisationId, t.createdAt, t.id),
    check('badges_name', sql`char_length(${t.name}) between 1 and 80`),
    check('badges_about', sql`char_length(${t.about}) between 1 and 500`),
    check('badges_shape', sql`${t.shape} in ('round', 'shield', 'hexagon', 'star')`),
  ],
);

/** The course or the learning path that gives a badge. Without a row only an admin gives it. */
export const badgeGoals = pgTable(
  'badge_goals',
  {
    badgeId: uuid('badge_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id'),
    pathId: uuid('path_id'),
  },
  (t) => [
    foreignKey({
      name: 'badge_goals_badge',
      columns: [t.badgeId, t.organisationId],
      foreignColumns: [badges.id, badges.organisationId],
    }).onDelete(cascade),
    // Without its course or path the badge is still there, for an admin to give.
    foreignKey({
      name: 'badge_goals_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'badge_goals_path',
      columns: [t.pathId, t.organisationId],
      foreignColumns: [learningPaths.id, learningPaths.organisationId],
    }).onDelete(cascade),
    index('badge_goals_of_company').on(t.organisationId),
    index('badge_goals_of_course').on(t.courseId),
    index('badge_goals_of_path').on(t.pathId),
    check('badge_goals_one', sql`num_nonnulls(${t.courseId}, ${t.pathId}) = 1`),
  ],
);

/** Who has which badge. The database itself adds a row when a course or a path is finished. */
export const badgeAwards = pgTable(
  'badge_awards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    badgeId: uuid('badge_id').notNull(),
    userId: uuid('user_id').notNull(),
    /** The course or the path that was finished for it. Null: an admin gave it. */
    earnedBy: uuid('earned_by'),
    givenAt: at('given_at').notNull().defaultNow(),
    takenBackAt: at('taken_back_at'),
    /** An admin took it, so it comes again only by hand, and not by a course or a path. */
    takenBackByAdmin: boolean('taken_back_by_admin').notNull().default(false),
    /** The secret part of the address of its public page. Null, as at first: it has none. */
    pageKey: text('page_key'),
  },
  (t) => [
    // No cascade: a badge that somebody has, or had, is not deleted.
    foreignKey({
      name: 'badge_awards_badge',
      columns: [t.badgeId, t.organisationId],
      foreignColumns: [badges.id, badges.organisationId],
    }),
    foreignKey({
      name: 'badge_awards_person',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    uniqueIndex('badge_awards_held')
      .on(t.badgeId, t.userId)
      .where(sql`${t.takenBackAt} is null`),
    check('badge_awards_by_admin', sql`not ${t.takenBackByAdmin} or ${t.takenBackAt} is not null`),
    uniqueIndex('badge_awards_page')
      .on(t.pageKey)
      .where(sql`${t.pageKey} is not null`),
    check('badge_awards_page_key', sql`${t.pageKey} ~ '^[A-Za-z0-9_-]{43}$'`),
    index('badge_awards_of_person').on(t.userId),
    index('badge_awards_of_company').on(t.organisationId),
  ],
);
