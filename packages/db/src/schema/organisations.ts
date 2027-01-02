import { sql } from 'drizzle-orm';
import { boolean, check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Same list as in @open-lms/contracts; a test in the API keeps them equal.
export const LEARNER_THEME_IDS = ['atlas', 'paper', 'studio'] as const;

/** As `LearnerLayout` in @open-lms/contracts, which every reader checks it with. */
export interface LearnerLayoutRow {
  ground: 'picture' | 'plain';
  text: 'standard' | 'large';
  spacing: 'standard' | 'roomy';
}

export const organisations = pgTable(
  'organisations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').unique(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** The Keycloak subject that made it with "New LMS". Counted for the limit per account. */
    createdBySubject: text('created_by_subject'),
    /** A key for each ready course it was given. It gets each once, whatever becomes of it. */
    readyCourses: text('ready_courses').array().notNull().default([]),
    /** The look of its learner app; null for the default. No check: an id that is gone means the default. */
    desktopApp: boolean('desktop_app').notNull().default(false),
    /** Learners may have a written lesson explained by the company's AI provider. */
    lessonExplanations: boolean('lesson_explanations').notNull().default(false),
    /** Whether a request for a course goes to the direct manager of the person who asks. */
    requestsToManager: boolean('requests_to_manager').notNull().default(false),
    learnerTheme: text('learner_theme', { enum: LEARNER_THEME_IDS }),
    /** Null: the standard background, text size and spacing. */
    learnerLayout: jsonb('learner_layout').$type<LearnerLayoutRow>(),
    /** The language of everyone who has not chosen one. No check, as above: null and an unknown one mean English. */
    language: text('language'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('organisations_created_by_subject').on(t.createdBySubject),
    check(
      'organisations_slug_format',
      sql`char_length(${t.slug}) between 3 and 40
          and ${t.slug} collate "C" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
  ],
);
