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
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { groups } from './groups.js';
import { orgUnits } from './org-units.js';
import { organisations } from './organisations.js';

const at = (name: string) => timestamp(name, { withTimezone: true }).notNull();
const cascade = 'cascade';

const isMidnight = (time: AnyPgColumn) =>
  sql`${time} at time zone 'UTC' = date_trunc('day', ${time} at time zone 'UTC')`;

/** An event of the company's own, which stands in people's calendars beside their due dates. */
export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: cascade }),
    title: text('title').notNull(),
    /** Whole days go from one midnight in UTC to another: they are the same days for everyone. */
    allDay: boolean('all_day').notNull().default(false),
    startsAt: at('starts_at'),
    endsAt: at('ends_at'),
    /** The zone it was written in, by name. The times themselves are moments. */
    timeZone: text('time_zone').notNull(),
    place: text('place'),
    link: text('link'),
    note: text('note'),
    /** `chosen`: the groups and teams in `calendar_event_audience`. */
    audience: text('audience', { enum: ['everyone', 'chosen', 'course'] }).notNull(),
    courseId: uuid('course_id'),
    /** One more with each change, so that of two people the second is told. */
    revision: integer('revision').notNull().default(0),
    /** From a file: which event of it this is, made short, and which time of one that repeats. */
    importUid: text('import_uid'),
    importPart: text('import_part'),
    /** What the file said last. The same again is no change, also after a change by hand. */
    importHash: text('import_hash'),
    createdAt: at('created_at').defaultNow(),
    updatedAt: at('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Target for the key that keeps an audience in the company of its event.
    unique('calendar_events_company').on(t.id, t.organisationId),
    index('calendar_events_by_end').on(t.organisationId, t.endsAt, t.id),
    index('calendar_events_course').on(t.courseId),
    unique('calendar_events_import').on(t.organisationId, t.importUid, t.importPart),
    foreignKey({
      name: 'calendar_events_course_company_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete(cascade),
    check('calendar_events_title', sql`char_length(${t.title}) between 1 and 120`),
    check('calendar_events_place', sql`char_length(${t.place}) between 1 and 200`),
    check('calendar_events_note', sql`char_length(${t.note}) between 1 and 1000`),
    check('calendar_events_link', sql`${t.link} ~ '^https://' and char_length(${t.link}) <= 2048`),
    check('calendar_events_time_zone', sql`char_length(${t.timeZone}) between 1 and 128`),
    check('calendar_events_ends_later', sql`${t.endsAt} > ${t.startsAt}`),
    check(
      'calendar_events_whole_days',
      sql`not ${t.allDay} or (${isMidnight(t.startsAt)} and ${isMidnight(t.endsAt)})`,
    ),
    check('calendar_events_audience', sql`${t.audience} in ('everyone', 'chosen', 'course')`),
    check(
      'calendar_events_import_is_whole',
      sql`num_nonnulls(${t.importUid}, ${t.importPart}, ${t.importHash}) in (0, 3)`,
    ),
    check(
      'calendar_events_course_has_one',
      sql`(${t.audience} = 'course') = (${t.courseId} is not null)`,
    ),
  ],
);

/** One group, or one team or division with all below it, that an event is for. */
export const calendarEventAudience = pgTable(
  'calendar_event_audience',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    groupId: uuid('group_id'),
    orgUnitId: uuid('org_unit_id'),
  },
  (t) => [
    unique('calendar_event_audience_group').on(t.eventId, t.groupId),
    unique('calendar_event_audience_unit').on(t.eventId, t.orgUnitId),
    index('calendar_event_audience_of_company').on(t.organisationId),
    // For the deletion of a group or a team.
    index('calendar_event_audience_by_group').on(t.groupId),
    index('calendar_event_audience_by_unit').on(t.orgUnitId),
    foreignKey({
      name: 'calendar_event_audience_event_fk',
      columns: [t.eventId, t.organisationId],
      foreignColumns: [calendarEvents.id, calendarEvents.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'calendar_event_audience_group_fk',
      columns: [t.groupId, t.organisationId],
      foreignColumns: [groups.id, groups.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'calendar_event_audience_unit_fk',
      columns: [t.orgUnitId, t.organisationId],
      foreignColumns: [orgUnits.id, orgUnits.organisationId],
    }).onDelete(cascade),
    check('calendar_event_audience_is_one', sql`num_nonnulls(${t.groupId}, ${t.orgUnitId}) = 1`),
  ],
);
