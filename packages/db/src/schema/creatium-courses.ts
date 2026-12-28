import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

// Same lists as in @open-lms/contracts; the API's types keep them equal.
const STATUSES = ['making', 'ready', 'failed'] as const;
const PROBLEMS = [
  'not_allowed',
  'key_missing',
  'key_refused',
  'no_access',
  'out_of_tokens',
  'not_accepted',
  'lesson_gone',
  'not_made',
  'remix_not_applied',
  'lost',
  'package_refused',
  'no_room',
  'timed_out',
] as const;
export type CreatiumCourseFault = (typeof PROBLEMS)[number];

/** A course asked for from Creatium, which takes longer than the chat that asked for it may last. */
export const creatiumCourses = pgTable(
  'creatium_courses',
  {
    /** Also what Creatium knows the request by, so sending it again makes nothing twice. */
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    askedBy: uuid('asked_by').references(() => users.id, { onDelete: 'set null' }),
    via: text('via', { enum: ['claude', 'chatgpt'] }),
    /** The lesson at Creatium it is made from. Empty for one made from nothing. */
    fromLessonId: text('from_lesson_id'),
    title: text('title').notNull(),
    description: text('description'),
    /** What Creatium is sent. Emptied once Creatium has it: it can hold the company's own papers. */
    request: jsonb('request').$type<Record<string, unknown>>(),
    /** Tells whether the same course is asked for again, after `request` is emptied. */
    requestDigest: text('request_digest').notNull(),
    status: text('status', { enum: STATUSES }).notNull().default('making'),
    problem: text('problem', { enum: PROBLEMS }),
    /** Which saved key it was sent with. Another may be another account, so it is never sent with one. */
    keyChangedAt: timestamp('key_changed_at', { withTimezone: true }),
    jobId: text('job_id'),
    lessonId: text('lesson_id'),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    /** Who works on it now. Only they may change it until `nextLookAt`. */
    claim: uuid('claim'),
    nextLookAt: timestamp('next_look_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('creatium_courses_status', sql`${t.status} in ('making', 'ready', 'failed')`),
    check('creatium_courses_problem', sql`(${t.status} = 'failed') = (${t.problem} is not null)`),
    index('creatium_courses_due')
      .on(t.nextLookAt)
      .where(sql`${t.status} = 'making'`),
    index('creatium_courses_asked').on(t.organisationId, t.askedBy, t.createdAt),
  ],
);
