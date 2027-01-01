import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { organisations } from './organisations.js';
import { type questions } from './questions.js';

/** A question with the words it had when it was asked. A later change in the bank leaves it. */
export type AskedQuestionJson = Pick<
  typeof questions.$inferSelect,
  'id' | 'kind' | 'text' | 'options' | 'accepted' | 'explanation'
>;

/** What someone answered: what they chose, and the words of it. */
export interface GivenAnswerJson {
  /** Empty for a short text. */
  optionIds: string[];
  words: string[];
  right: boolean;
}

/**
 * One try at a lesson of questions. What was asked and what was answered stay in it, and the next
 * try is a new row.
 */
export const questionTries = pgTable(
  'question_tries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    /** 1 for the first try. */
    number: integer('number').notNull(),
    /** With what is right: it never goes to a learner as it is. */
    questions: jsonb('questions').$type<AskedQuestionJson[]>().notNull(),
    /** In the order of the questions. Shorter while the try runs. */
    answers: jsonb('answers').$type<GivenAnswerJson[]>().notNull().default([]),
    /** As the lesson was set when the try began. */
    passPercent: integer('pass_percent').notNull(),
    /** From 0 to 100. It changes no skill level. Empty while the try runs, and then kept. */
    score: integer('score'),
    passed: boolean('passed'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    unique('question_tries_attempt_number_unique').on(t.attemptId, t.number),
    foreignKey({
      name: 'question_tries_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('question_tries_number_positive', sql`${t.number} >= 1`),
    check(
      'question_tries_answers_fit',
      sql`jsonb_array_length(${t.questions}) between 1 and 50
        and jsonb_array_length(${t.answers}) <= jsonb_array_length(${t.questions})`,
    ),
    check('question_tries_pass_in_range', sql`${t.passPercent} between 1 and 100`),
    check('question_tries_score_in_range', sql`${t.score} between 0 and 100`),
    check(
      'question_tries_result_is_whole',
      sql`(${t.finishedAt} is null) = (${t.score} is null)
        and (${t.finishedAt} is null) = (${t.passed} is null)`,
    ),
  ],
);
