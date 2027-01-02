import { sql, type SQL } from 'drizzle-orm';
import { columns } from '../move/types.js';
import * as schema from '../schema.js';
import { cleanState } from './clean.js';
import { courseTitle, itemTitle } from './names.js';
import { ofAttempt, ofEnrolment } from './person-tables.js';
import { type GivenTable } from './types.js';

const ofDate = (what: SQL): SQL => sql`(select ${what} from session_dates d where d.id = date_id)`;

/** What a person did in a lesson, and what their coaches and trainers said about it. */
export const ATTEMPT_TABLES: readonly GivenTable[] = [
  {
    table: schema.attempts,
    time: schema.attempts.startedAt,
    file: 'learning',
    as: 'attempts',
    why: 'how far they got, and where they stopped',
    gives: columns(
      `id number started_at last_activity_at progress time_spent_seconds state
       completed_at`,
    ),
    leaves: columns('organisation_id enrolment_id item_id past_item_id'),
    reads: {
      // As it was before a renewal set it aside.
      number: sql`case when number < 0 then -number % 1000000 else number end`,
      enrollment_id: sql`enrolment_id`,
      course: sql`(select ${courseTitle(sql`e.course_id`)} from enrolments e where e.id = enrolment_id)`,
      lesson: itemTitle(sql`coalesce(item_id, past_item_id)`),
    },
    whose: ofEnrolment,
    clean: cleanState,
  },
  {
    table: schema.sessionSignUps,
    time: schema.sessionSignUps.signedUpAt,
    file: 'learning',
    as: 'session_sign_ups',
    why: 'the dates they signed up for, and whether they were there',
    gives: columns('attempt_id state signed_up_at joined_at mark marked_at'),
    leaves: columns('id organisation_id date_id marked_by lesson_done_at course_done_at'),
    reads: {
      lesson: ofDate(itemTitle(sql`d.item_id`)),
      starts_at: ofDate(sql`d.starts_at`),
      ends_at: ofDate(sql`d.ends_at`),
      time_zone: ofDate(sql`d.time_zone`),
      place: ofDate(sql`d.place`),
      canceled_at: ofDate(sql`d.canceled_at`),
    },
    whose: ofAttempt,
  },
  {
    table: schema.launchResults,
    time: schema.launchResults.recordedAt,
    file: 'learning',
    as: 'practice_scores',
    why: 'their scores with coaches and roleplays',
    gives: columns('attempt_id score coach_note recorded_at'),
    ownOnly: ['coach_note'],
    leaves: columns('launch_id organisation_id note_forgotten'),
    whose: ofAttempt,
  },
];
