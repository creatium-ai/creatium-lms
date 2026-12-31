// Keep out of the schema barrel until the provisional SQL has its migration slot.
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses, enrolments } from './courses.js';

export const courseCertificateSettings = pgTable(
  'course_certificate_settings',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    validForMonths: integer('valid_for_months'),
  },
  (t) => [
    check('certificate_term', sql`${t.validForMonths} between 1 and 120`),
    foreignKey({
      name: 'certificate_settings_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
  ],
);

export const courseCertificates = pgTable(
  'course_certificates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    enrolmentId: uuid('enrolment_id').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull(),
    completedOn: date('completed_on').notNull(),
    expiresOn: date('expires_on'),
    company: text('company').notNull(),
    course: text('course').notNull(),
    recipient: text('recipient'),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    shared: boolean('shared').notNull().default(false),
  },
  (t) => [
    foreignKey({
      name: 'certificate_enrolment',
      columns: [t.enrolmentId, t.organisationId],
      foreignColumns: [enrolments.id, enrolments.organisationId],
    }).onDelete('cascade'),
    uniqueIndex('certificate_completion')
      .on(t.enrolmentId, t.completedAt)
      .where(sql`${t.withdrawnAt} is null`),
    check(
      'certificate_expiration',
      sql`${t.expiresOn} is null or ${t.expiresOn} > ${t.completedOn}`,
    ),
    check('certificate_recipient', sql`(${t.recipient} is null) = (${t.issuedAt} is null)`),
    check(
      'certificate_private_pending',
      sql`not ${t.shared} or (${t.issuedAt} is not null and ${t.withdrawnAt} is null)`,
    ),
    check(
      'certificate_safe_recipient',
      sql`${t.recipient} is not distinct from public.certificate_name(${t.recipient})`,
    ),
  ],
);
