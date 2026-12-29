import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { type AuditVia } from '../audit-actor.js';
import { courses } from './courses.js';
import { users } from './people.js';

export const ASSISTANTS = ['claude', 'chatgpt'] as const satisfies AuditVia[];
export const WAITING_STATES = ['waiting', 'applied', 'discarded'] as const;

/**
 * What an assistant wants changed in a published course. Learners get nothing of it until a person
 * applies it. What was asked is never written over: whoever decides, decides on what they saw.
 */
export const waitingCourseChanges = pgTable(
  'waiting_course_changes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    /** What it changes: `details`, `outline`, or `page:` with the id of the page. */
    about: text('about').notNull(),
    /** One change, as the API's shapes have it: its kind, where it goes and what was sent. */
    change: jsonb('change').$type<Record<string, unknown>>().notNull(),
    /** The modules a change of the outline was made from. Details and pages name theirs in it. */
    modulesRevision: integer('modules_revision'),
    askedBy: uuid('asked_by').references(() => users.id, { onDelete: 'set null' }),
    via: text('via', { enum: ASSISTANTS }).notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull().defaultNow(),
    state: text('state', { enum: WAITING_STATES }).notNull().default('waiting'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'waiting_course_changes_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    // A second change of the same thing would no longer fit once the first is applied.
    uniqueIndex('waiting_course_changes_one_waits')
      .on(t.courseId, t.about)
      .where(sql`${t.state} = 'waiting'`),
    index('waiting_course_changes_course').on(t.courseId),
    index('waiting_course_changes_asked_by').on(t.askedBy),
    index('waiting_course_changes_decided_by').on(t.decidedBy),
    check(
      'waiting_course_changes_about',
      sql`${t.about} in ('details', 'outline') or ${t.about} ~ '^page:[0-9a-f-]{36}$'`,
    ),
    check(
      'waiting_course_changes_outline_revision',
      sql`(${t.about} = 'outline') = (${t.modulesRevision} is not null)`,
    ),
    check('waiting_course_changes_via', sql`${t.via} in ('claude', 'chatgpt')`),
    check(
      'waiting_course_changes_state',
      sql`${t.state} in ('waiting', 'applied', 'discarded')
        and (${t.state} = 'waiting') = (${t.decidedAt} is null)`,
    ),
  ],
);
