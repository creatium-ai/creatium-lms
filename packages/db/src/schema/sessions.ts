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
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { courseItems } from './course-modules.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const ATTENDANCE = ['present', 'absent', 'excused'] as const;
export const SIGN_UP_STATES = ['going', 'waiting'] as const;

const at = (name: string) => timestamp(name, { withTimezone: true });
const company = () =>
  uuid('organisation_id')
    .notNull()
    .references(() => organisations.id, { onDelete: 'cascade' });

/** One date of a classroom session. The id is made by the page, so a retry adds nothing. */
export const sessionDates = pgTable(
  'session_dates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    itemId: uuid('item_id').notNull(),
    startsAt: at('starts_at').notNull(),
    endsAt: at('ends_at').notNull(),
    /** The zone it was written in, by name. The times themselves are moments. */
    timeZone: text('time_zone').notNull(),
    place: text('place'),
    link: text('link'),
    /** Online, in a room on the company's own meeting server. */
    inMeetingRoom: boolean('in_meeting_room').notNull().default(false),
    /** Empty: as many as want to. */
    places: integer('places'),
    leader: text('leader'),
    /** One more with each change, so that of two authors the second is told. */
    revision: integer('revision').notNull().default(0),
    /** Set once and kept. */
    canceledAt: at('canceled_at'),
    /** When the people signed up were reminded. Empty again for a new time. */
    remindedAt: at('reminded_at'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    // Target for the key that keeps a sign-up in the organisation of its date.
    unique('session_dates_id_organisation_id_unique').on(t.id, t.organisationId),
    index('session_dates_item').on(t.itemId, t.startsAt),
    index('session_dates_coming')
      .on(t.startsAt)
      .where(sql`${t.canceledAt} is null`),
    foreignKey({
      name: 'session_dates_item_organisation_fk',
      columns: [t.itemId, t.organisationId],
      foreignColumns: [courseItems.id, courseItems.organisationId],
    }).onDelete('cascade'),
    check('session_dates_ends_later', sql`${t.endsAt} > ${t.startsAt}`),
    check('session_dates_time_zone_length', sql`char_length(${t.timeZone}) between 1 and 128`),
    check(
      'session_dates_is_somewhere',
      sql`${t.place} is not null or ${t.link} is not null or ${t.inMeetingRoom}`,
    ),
    check('session_dates_place_length', sql`char_length(${t.place}) between 1 and 200`),
    check('session_dates_leader_length', sql`char_length(${t.leader}) between 1 and 200`),
    check(
      'session_dates_link_https',
      sql`${t.link} ~ '^https://' and char_length(${t.link}) <= 2048`,
    ),
    check('session_dates_places_in_range', sql`${t.places} between 1 and 10000`),
  ],
);

/**
 * One person on one date: with a place, or waiting for one. It hangs on their attempt at the
 * lesson, so a person's data and a move take it along.
 */
export const sessionSignUps = pgTable(
  'session_sign_ups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    dateId: uuid('date_id').notNull(),
    attemptId: uuid('attempt_id').notNull(),
    state: text('state', { enum: SIGN_UP_STATES }).notNull(),
    /** The place in the line. */
    signedUpAt: at('signed_up_at').notNull().defaultNow(),
    /** When they first went into the meeting room. A hint for whoever marks, and no mark. */
    joinedAt: at('joined_at'),
    mark: text('mark', { enum: ATTENDANCE }),
    markedAt: at('marked_at'),
    markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The completion this mark gave: of the lesson, and of the course with it. Taking the mark back
     * clears only a completion of this very moment, never one that came another way or later.
     */
    lessonDoneAt: at('lesson_done_at'),
    courseDoneAt: at('course_done_at'),
  },
  (t) => [
    unique('session_sign_ups_date_attempt_unique').on(t.dateId, t.attemptId),
    index('session_sign_ups_line').on(t.dateId, t.state, t.signedUpAt, t.id),
    index('session_sign_ups_attempt').on(t.attemptId),
    // For the delete of a person, which looks for the marks they gave.
    index('session_sign_ups_marked_by')
      .on(t.markedBy)
      .where(sql`${t.markedBy} is not null`),
    foreignKey({
      name: 'session_sign_ups_date_organisation_fk',
      columns: [t.dateId, t.organisationId],
      foreignColumns: [sessionDates.id, sessionDates.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'session_sign_ups_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('session_sign_ups_state_known', sql`${t.state} in ('going', 'waiting')`),
    check('session_sign_ups_mark_known', sql`${t.mark} in ('present', 'absent', 'excused')`),
    check(
      'session_sign_ups_mark_is_whole',
      sql`(${t.mark} is null) = (${t.markedAt} is null)
        and (${t.mark} is null or ${t.state} = 'going')
        and (${t.mark} is not distinct from 'present'
          or (${t.lessonDoneAt} is null and ${t.courseDoneAt} is null))`,
    ),
  ],
);
