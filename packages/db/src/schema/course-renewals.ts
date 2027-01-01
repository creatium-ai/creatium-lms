import { sql } from 'drizzle-orm';
import {
  doublePrecision,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { courseCertificates } from './course-certificates.js';
import { enrolments } from './courses.js';
import { ltiLineItems } from './lti-launches.js';

/**
 * One time somebody takes a course again to renew their certificate. A trigger finishes it with the
 * course's own attempt and writes the new certificate, so every way to finish a course does both.
 */
export const courseRenewals = pgTable(
  'course_renewals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    enrolmentId: uuid('enrolment_id').notNull(),
    /** The certificate that runs out. */
    certificateId: uuid('certificate_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    /** The moment of the new completion, and so the `completed_at` of the new certificate. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('course_renewals_one_open')
      .on(t.enrolmentId)
      .where(sql`${t.finishedAt} is null`),
    index('course_renewals_enrolment').on(t.enrolmentId),
    index('course_renewals_certificate').on(t.certificateId),
    foreignKey({
      name: 'course_renewals_enrolment_fk',
      columns: [t.enrolmentId, t.organisationId],
      foreignColumns: [enrolments.id, enrolments.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'course_renewals_certificate_fk',
      columns: [t.certificateId],
      foreignColumns: [courseCertificates.id],
    }).onDelete('cascade'),
  ],
);

/**
 * What outside tools had said when a renewal began. `lti_results` holds one score per person, which
 * the next one replaces. Written once and never changed.
 */
export const ltiEarlierResults = pgTable(
  'lti_earlier_results',
  {
    attemptId: uuid('attempt_id').notNull(),
    lineItemId: uuid('line_item_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    scoreGiven: doublePrecision('score_given'),
    scoreMaximum: doublePrecision('score_maximum'),
    comment: text('comment'),
    activityProgress: text('activity_progress').notNull(),
    gradingProgress: text('grading_progress').notNull(),
    scoredAt: timestamp('scored_at', { withTimezone: true, precision: 6 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ name: 'lti_earlier_results_pk', columns: [t.attemptId, t.lineItemId] }),
    index('lti_earlier_results_line_item').on(t.lineItemId),
    foreignKey({
      name: 'lti_earlier_results_attempt_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'lti_earlier_results_line_item_fk',
      columns: [t.lineItemId, t.organisationId],
      foreignColumns: [ltiLineItems.id, ltiLineItems.organisationId],
    }).onDelete('cascade'),
  ],
);
