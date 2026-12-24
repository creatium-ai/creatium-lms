import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Same list as in @open-lms/contracts; a test in the API keeps them equal.
export const LEARNER_THEME_IDS = ['paper', 'studio'] as const;

export const organisations = pgTable(
  'organisations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').unique(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** When the install's ready courses were given. They are given once, whatever becomes of them. */
    readyCoursesAt: timestamp('ready_courses_at', { withTimezone: true }),
    /** The look of its learner app; null for the default. No check: an id that is gone means the default. */
    learnerTheme: text('learner_theme', { enum: LEARNER_THEME_IDS }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'organisations_slug_format',
      sql`char_length(${t.slug}) between 3 and 40
          and ${t.slug} collate "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
  ],
);
