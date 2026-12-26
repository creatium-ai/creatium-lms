import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses, enrolments } from './courses.js';
import { users } from './people.js';

export interface SurveyQuestionJson {
  id: string;
  kind: 'stars' | 'choice' | 'text';
  text: string;
  /** Empty unless the kind is `choice`. */
  options: { id: string; text: string }[];
}
/** By the id of the question. One that was taken out since keeps its answers, which nobody is shown. */
export type SurveyAnswersJson = Record<
  string,
  { stars: number } | { optionId: string } | { text: string }
>;
export const SURVEY_OUTCOMES = ['sent', 'skipped'] as const;

/** What a course asks after it is finished. No row means it asks nothing. */
export const courseSurveys = pgTable(
  'course_surveys',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    enabled: boolean('enabled').notNull(),
    withNames: boolean('with_names').notNull(),
    questions: jsonb('questions').$type<SurveyQuestionJson[]>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: 'course_surveys_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('course_surveys_organisation').on(t.organisationId),
    check('course_surveys_questions_count', sql`jsonb_array_length(${t.questions}) <= 5`),
    check(
      'course_surveys_enabled_asks',
      sql`not ${t.enabled} or jsonb_array_length(${t.questions}) > 0`,
    ),
  ],
);

/**
 * Who has sent or skipped the survey of a course, so nobody is asked twice. It has no time and does
 * not say which answer is theirs: without names nothing here leads from a person to an answer.
 */
export const surveyAsked = pgTable(
  'survey_asked',
  {
    enrolmentId: uuid('enrolment_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    outcome: text('outcome', { enum: SURVEY_OUTCOMES }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'survey_asked_enrolment_organisation_fk',
      columns: [t.enrolmentId, t.organisationId],
      foreignColumns: [enrolments.id, enrolments.organisationId],
    }).onDelete('cascade'),
    index('survey_asked_organisation').on(t.organisationId),
    check('survey_asked_outcome_known', sql`${t.outcome} in ('sent', 'skipped')`),
  ],
);

/** One person's answers. `user_id` and the time are there only when the learner was told so. */
export const surveyAnswers = pgTable(
  'survey_answers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    userId: uuid('user_id'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    /** Only a complete group or a named answer is shown. */
    shown: boolean('shown').notNull(),
    /** Sorted question ids until this group closes or the author edits the questions. */
    waitingFor: text('waiting_for'),
    answers: jsonb('answers').$type<SurveyAnswersJson>().notNull(),
  },
  (t) => [
    foreignKey({
      name: 'survey_answers_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'survey_answers_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    index('survey_answers_course').on(t.courseId),
    index('survey_answers_organisation').on(t.organisationId),
    index('survey_answers_user')
      .on(t.userId)
      .where(sql`${t.userId} is not null`),
    check('survey_answers_name_and_time', sql`num_nonnulls(${t.userId}, ${t.answeredAt}) <> 1`),
    check('survey_answers_named_are_shown', sql`${t.userId} is null or ${t.shown}`),
  ],
);
